"use client";

import { FolderOpen, FolderTree, GitBranch, Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type AddInput =
  | { kind: "local"; path: string; bulk?: boolean }
  | { kind: "github"; url: string };

interface Props {
  busy: boolean;
  githubTokenConfigured: boolean;
  onAdd: (input: AddInput) => Promise<string | null>;
}

export function AddProjectForm({ busy, githubTokenConfigured, onAdd }: Props) {
  const [tab, setTab] = useState("local");
  const [path, setPath] = useState("");
  const [parent, setParent] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent, input: AddInput, clear: () => void) {
    e.preventDefault();
    setError(null);
    const err = await onAdd(input);
    if (err) setError(err);
    else clear();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add projects</CardTitle>
        <CardDescription>
          Register a folder on this machine or a GitHub repository. Node and PHP manifests are found
          automatically.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Tabs value={tab} onValueChange={(v) => { setTab(String(v)); setError(null); }}>
          <TabsList>
            <TabsTrigger value="local"><FolderOpen /> Local path</TabsTrigger>
            <TabsTrigger value="bulk"><FolderTree /> Parent folder</TabsTrigger>
            <TabsTrigger value="github"><GitBranch /> GitHub URL</TabsTrigger>
          </TabsList>

          <TabsContent value="local">
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => submit(e, { kind: "local", path }, () => setPath(""))}>
              <Input
                aria-label="Local project path"
                placeholder="/home/you/code/my-app  or  ./fixtures/node-vulnerable"
                value={path}
                onChange={(e) => { setPath(e.target.value); setError(null); }}
                disabled={busy}
              />
              <Button type="submit" disabled={busy || !path.trim()}>
                {busy && <Loader2 className="animate-spin" />} Add project
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="bulk">
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => submit(e, { kind: "local", path: parent, bulk: true }, () => setParent(""))}>
              <Input
                aria-label="Parent folder path"
                placeholder="/home/you/code  (every sub-folder with a manifest is added)"
                value={parent}
                onChange={(e) => { setParent(e.target.value); setError(null); }}
                disabled={busy}
              />
              <Button type="submit" disabled={busy || !parent.trim()}>
                {busy && <Loader2 className="animate-spin" />} Add all
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="github">
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => submit(e, { kind: "github", url }, () => setUrl(""))}>
              <Input
                aria-label="GitHub repository URL"
                placeholder="https://github.com/owner/repo"
                value={url}
                onChange={(e) => { setUrl(e.target.value); setError(null); }}
                disabled={busy}
              />
              <Button type="submit" disabled={busy || !url.trim()}>
                {busy && <Loader2 className="animate-spin" />} Clone &amp; add
              </Button>
            </form>
            <p className="mt-2 text-xs text-muted-foreground">
              {githubTokenConfigured
                ? "A GitHub token is configured, so private repositories you can read will work."
                : "Public repositories work as-is. For private repositories set GITHUB_TOKEN or PACKAGE_TOOL_GITHUB_TOKEN and restart."}
            </p>
          </TabsContent>
        </Tabs>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
