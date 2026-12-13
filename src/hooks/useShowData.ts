import { useSession } from "next-auth/react";
import { useScriptContext, type ProjectSource } from "~/app/context";
import { type GetAllResponse } from "~/server/api/routers/scriptData";
import { LOCAL_SOURCE_ENABLED } from "~/lib/sources";
import { api } from "~/trpc/react";

// Every show list by source, plus the selected show and scene; `publicFallback` is the server-rendered public list
export function useShowData(publicFallback?: GetAllResponse) {
  const { data: session } = useSession();
  const signedIn = !!session?.user;
  const { selectedProject, selectedScene } = useScriptContext();
  const options = { refetchOnWindowFocus: false };
  const local = api.scriptData.getAll.useQuery(
    { dataSource: "local" },
    { ...options, enabled: LOCAL_SOURCE_ENABLED },
  );
  const publicShows = api.scriptData.getAll.useQuery({ dataSource: "public" }, options);
  const user = api.scriptData.getAll.useQuery(
    { dataSource: "firestore" },
    { ...options, enabled: signedIn },
  );
  const shared = api.scriptData.getAll.useQuery(
    { dataSource: "shared" },
    { ...options, enabled: signedIn },
  );

  const bySource: Record<ProjectSource, GetAllResponse | undefined> = {
    local: local.data,
    public: publicShows.data ?? publicFallback,
    user: user.data,
    shared: shared.data,
  };
  const project = selectedProject
    ? bySource[selectedProject.source]?.allData.find(
        (p) => p.project === selectedProject.name,
      )
    : undefined;
  const scene = project?.scenes.find((s) => s.title === selectedScene);

  return { bySource, project, scene };
}
