"use client";
// Route wrapper: /therapy-sessions/[id]
// ?past= opens that past session in the History tab's side panel.
import { useRouter, useSearchParams } from "next/navigation";
import SessionDocumentView from "./SessionDocumentView";

export default function SessionRoute({ id }: { id: string }) {
  const router = useRouter();
  const past = useSearchParams().get("past");
  return <SessionDocumentView key={id} sessionId={id} pastId={past} onBack={() => router.push("/therapy-sessions")} />;
}
