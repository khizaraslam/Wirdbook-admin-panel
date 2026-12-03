import { useEffect, useState } from "react";
import {
  IslamicStoriesApi,
  type StorySummary,
} from "@/libs/apis/islamic-stories.api";

export default function SimilarStories({
  text,
  storyId,
}: {
  text: string;
  storyId?: number;
}) {
  const query = text.trim().slice(0, 200);
  const [result, setResult] = useState<{
    query: string;
    items: StorySummary[];
    failed?: boolean;
  } | null>(null);

  useEffect(() => {
    if (query.length < 3) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void IslamicStoriesApi.search(query)
        .then(({ items }) => {
          if (active)
            setResult({
              query,
              items: items
                .filter((item) => item.story_id !== storyId)
                .slice(0, 5),
            });
        })
        .catch(() => {
          if (active) setResult({ query, items: [], failed: true });
        });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, storyId]);

  if (query.length < 3 || result?.query !== query) return null;
  if (!result.items.length && !result.failed) return null;

  return (
    <div
      role="status"
      className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-gray-800"
    >
      {result.failed ? (
        "Could not check for similar stories."
      ) : (
        <>
          <p className="font-semibold">Similar existing stories</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {result.items.map((story) => (
              <li key={story.story_id}>
                #{story.story_id} · {story.story_name.english} ·{" "}
                <bdi lang="ar">{story.story_name.arabic}</bdi>
                {!story.published && " (Draft)"}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
