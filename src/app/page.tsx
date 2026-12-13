import * as React from "react";
import { api } from "~/trpc/server";
import { ScriptProvider } from "./context";
import { AppShell } from "~/components/AppShell";

export default async function Home() {
  const projectData = await api.scriptData.getAll({ dataSource: "public" });

  return (
    <ScriptProvider>
      <AppShell projectData={projectData} />
    </ScriptProvider>
  );
}
