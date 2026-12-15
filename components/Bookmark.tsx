"use client";

import { useEffect, useState } from "react";
import { getNote, setBookmark } from "@/lib/review";

export function Bookmark({ id, onChange }: { id: string; onChange?: (value: boolean) => void }) {
  const [saved, setSaved] = useState<boolean>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    getNote(id).then((note) => { if (active) setSaved(!!note?.saved); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id]);
  async function toggle() {
    try {
      await setBookmark(id, !saved);
      setFailed(false);
      setSaved(!saved);
      onChange?.(!saved);
    } catch { setFailed(true); }
  }
  return <>
    <button type="button" className="btn bookmark" aria-pressed={!!saved} disabled={saved === undefined} onClick={toggle}>
      <svg width="15" height="18" viewBox="0 0 16 19" aria-hidden="true">
        <path d="M2 2h12v15l-6-4-6 4z" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>{saved ? "Bookmarked" : "Bookmark"}
    </button>
    {failed && <small role="alert">Check browser storage to save bookmarks.</small>}
  </>;
}
