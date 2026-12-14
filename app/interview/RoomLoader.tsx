"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { loadSession } from "@/lib/storage";
import type { Session } from "@/lib/types";
import { Room } from "./Room";

export function RoomLoader() {
  const router = useRouter();
  const id = useSearchParams().get("id");
  const [loaded, setLoaded] = useState<{ id: string; session: Session | null }>();
  const session = loaded?.id === id ? loaded.session : undefined;

  useEffect(() => {
    if (!id) return;
    let live = true;
    loadSession(id).then(
      (found) => {
        if (!live) return;
        if (found && found.status !== "in_progress") {
          router.replace(`/report/${encodeURIComponent(id)}`);
          return;
        }
        setLoaded({ id, session: found ?? null });
      },
      () => { if (live) setLoaded({ id, session: null }); },
    );
    return () => { live = false; };
  }, [id, router]);

  if (!id || session === null) {
    return (
      <main className="page page--narrow">
        <div className="empty">
          <h2>This interview was not found</h2>
          <p>Interviews are stored in the browser they started in.</p>
          <Link className="btn btn--primary" href="/setup">Start a new one</Link>
        </div>
      </main>
    );
  }
  if (!session) return <main className="page"><div className="skeleton" /></main>;
  return <Room key={id} session={session} />;
}
