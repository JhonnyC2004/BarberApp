import type { Notice } from "../errors";

export function NoticeLine({ notice }: { notice: Notice | null }) {
  if (!notice) {
    return null;
  }

  return (
    <div className={`notice ${notice.kind}`}>
      <p>{notice.text}</p>
      {notice.details && notice.details.length > 0 && (
        <ul className="notice-details">
          {notice.details.map((detail, index) => (
            <li key={`${detail.field}-${index}`}>
              <strong>{detail.field}</strong>: {detail.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
