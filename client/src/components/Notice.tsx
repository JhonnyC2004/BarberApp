import type { Notice } from "../errors";

export function NoticeLine({ notice }: { notice: Notice | null }) {
  if (!notice) {
    return null;
  }

  return <p className={`notice ${notice.kind}`}>{notice.text}</p>;
}
