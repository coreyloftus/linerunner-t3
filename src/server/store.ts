import { randomBytes } from "crypto";
import { TRPCError } from "@trpc/server";
import { FieldValue, type DocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "~/lib/firebase-admin";
import { isAdminEmail } from "~/lib/admin";
import { SCRIPT_LIMITS, SHOW_LIMIT_MESSAGE } from "~/lib/script-limits";
import type { ProjectJSON, RawProject } from "./scriptService";

// A user share points at the owner's doc, so recipients always read the current content
export interface ShareDoc {
  ownerId: string;
  ownerName?: string;
  sourceDocId?: string;
  project: string;
  allowedUsers: string[];
  shareToken?: string | null;
}

export const userDoc = (email: string) => adminDb.collection("users").doc(email);
const userShows = (email: string) => userDoc(email).collection("uploaded_data");
const shares = () => adminDb.collection("shared_projects");
const publicShows = () =>
  adminDb.collection("public").doc("public_scripts").collection("uploaded_data");

const readAll = async (query: FirebaseFirestore.Query) =>
  (await query.get()).docs.map((doc) => doc.data() as RawProject);

export const readShows = (email: string) => readAll(userShows(email));

export const readPublicShows = () => readAll(publicShows());

// Show names only, without reading the scenes
export async function readShowNames(email: string) {
  const snap = await userShows(email).select("project").get();
  return snap.docs.map((doc) => (doc.data() as RawProject).project);
}

// Exact match first; older shows may store names with stray whitespace, so fall back to a trimmed match
export async function findShow(email: string, projectName: string) {
  const exact = await userShows(email).where("project", "==", projectName).limit(1).get();
  let doc: DocumentSnapshot | undefined = exact.docs[0];
  if (!doc) {
    const names = await userShows(email).select("project").get();
    const match = names.docs.find((d) => {
      const name = (d.data() as RawProject).project;
      return typeof name === "string" && name.trim() === projectName.trim();
    });
    doc = match && (await match.ref.get());
  }
  return doc?.exists ? { id: doc.id, ref: doc.ref, data: doc.data() as RawProject } : null;
}

// Everyone but the admin is capped; writing the user doc serializes concurrent adds
export async function addShow(email: string, show: ProjectJSON): Promise<string> {
  const shows = userShows(email);
  if (isAdminEmail(email)) return (await shows.add(show)).id;
  const ref = shows.doc();
  await adminDb.runTransaction(async (tx) => {
    await tx.get(userDoc(email));
    const existing = await tx.get(shows.select().limit(SCRIPT_LIMITS.maxShowsPerUser));
    if (existing.size >= SCRIPT_LIMITS.maxShowsPerUser) {
      throw new TRPCError({ code: "FORBIDDEN", message: SHOW_LIMIT_MESSAGE });
    }
    tx.set(userDoc(email), { scriptsUpdatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.create(ref, show);
  });
  return ref.id;
}

export const newShareToken = () => randomBytes(16).toString("base64url");

export async function findShareForSource(email: string, sourceDocId: string) {
  const snap = await shares().where("sourceDocId", "==", sourceDocId).get();
  const doc = snap.docs.find((d) => (d.data() as ShareDoc).ownerId === email);
  return doc ? { id: doc.id, data: doc.data() as ShareDoc } : null;
}

export async function findShareByToken(token: string) {
  const snap = await shares().where("shareToken", "==", token).limit(1).get();
  const doc = snap.docs[0];
  return doc ? { id: doc.id, data: doc.data() as ShareDoc } : null;
}

export async function createShare(
  email: string,
  ownerName: string,
  sourceDocId: string,
  project: string,
) {
  const ref = await shares().add({
    ownerId: email,
    ownerName,
    sourceDocId,
    project,
    allowedUsers: [],
    shareToken: newShareToken(),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return ref.id;
}

export async function updateShare(id: string, data: Record<string, unknown>) {
  await shares()
    .doc(id)
    .update({ ...data, updatedAt: FieldValue.serverTimestamp() });
}

// Live content per share, in one batch read: the owner's doc for user shares, the stored copy for old admin shares
async function resolveShareContents(list: ShareDoc[]): Promise<(RawProject | null)[]> {
  const refs = list.flatMap((share) =>
    share.sourceDocId ? [userShows(share.ownerId).doc(share.sourceDocId)] : [],
  );
  const snaps = refs.length > 0 ? await adminDb.getAll(...refs) : [];
  let next = 0;
  return list.map((share) => {
    if (!share.sourceDocId) return share as RawProject;
    const snap = snaps[next++];
    return snap?.exists ? (snap.data() as RawProject) : null;
  });
}

export const resolveShareContent = async (share: ShareDoc) =>
  (await resolveShareContents([share]))[0] ?? null;

// Shows shared with this user whose content still exists
export async function readSharedShows(email: string) {
  const snap = await shares().where("allowedUsers", "array-contains", email).get();
  const list = snap.docs.map((doc) => doc.data() as ShareDoc);
  const contents = await resolveShareContents(list);
  return list.flatMap((share, i) => {
    const content = contents[i];
    return content ? [{ ownerId: share.ownerId, content }] : [];
  });
}

// Delete everything stored for a user: their doc, every subcollection, and their place in shares
export async function deleteUserData(
  email: string,
): Promise<{ sharesDeleted: number; sharesLeft: number }> {
  const [owned, joined] = await Promise.all([
    shares().where("ownerId", "==", email).get(),
    shares().where("allowedUsers", "array-contains", email).get(),
  ]);

  const writer = adminDb.bulkWriter();
  const ownedIds = new Set(owned.docs.map((doc) => doc.id));
  owned.docs.forEach((doc) => void writer.delete(doc.ref));
  const left = joined.docs.filter((doc) => !ownedIds.has(doc.id));
  left.forEach(
    (doc) =>
      void writer.update(doc.ref, {
        allowedUsers: FieldValue.arrayRemove(email),
        updatedAt: FieldValue.serverTimestamp(),
      }),
  );
  await writer.close();

  // Also clears subcollections under a parent doc that was never written
  await adminDb.recursiveDelete(userDoc(email));

  return { sharesDeleted: owned.size, sharesLeft: left.length };
}
