import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Search } from "lucide-react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import {
  getRequest,
  postRequest,
  putRequest,
} from "@/utils/helpers/common/http-methods";
import {
  confirmationPopup,
  successToaster,
} from "@/utils/helpers/common/alert-service";

function CategoryImage({ path }: { path: string }) {
  const [fallback, setFallback] = useState(false);
  const base = import.meta.env.DEV
    ? ""
    : String(import.meta.env.VITE_BASE_URL_PREFIX ?? "").replace(/\/$/, "");
  const seeded =
    /^\/uploads\/adhkar\/images\/(sleeping|toilet|handwash|mosque|ghar|garments|travel|food)\.svg$/.exec(
      path,
    );
  const src = fallback && seeded ? `/api/adhkar/icons/${seeded[1]}.svg` : path;
  const [failed, setFailed] = useState(false);

  if (!path || failed) {
    return (
      <span className="shrink-0 text-xs text-gray-500">
        {path ? "Image unavailable" : "No image"}
      </span>
    );
  }

  return (
    <img
      src={base + src}
      alt=""
      className="size-12 shrink-0 rounded border border-green-800 bg-green-700 p-1 object-contain"
      onError={() => {
        if (seeded && !fallback) setFallback(true);
        else setFailed(true);
      }}
    />
  );
}

type TextFields = { ar_text: string; en_text: string };
type Category = { id: number; title: TextFields; image: string };
type Topic = { id: number; categoryId: number; title: TextFields };
type Dua = {
  dua_id: number;
  subCategoryId: number;
  dua: TextFields;
  transliteration: string;
  reference?: TextFields | null;
  comment?: string;
};
type Catalog = {
  revision: number;
  categories: Category[];
  topics: Topic[];
  duas: Dua[];
};

const emptyText = { ar_text: "", en_text: "" };
const endpoint = "/api/admin/adhkar";
const fieldClass =
  "w-full rounded-lg border border-gray-300 bg-white p-2 text-sm";

function LocalizedFields({
  label,
  value,
  onChange,
  required = true,
}: {
  label: string;
  value: TextFields;
  onChange: (next: TextFields) => void;
  required?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(["en_text", "ar_text"] as const).map((language) => (
        <label key={language} className="space-y-1 text-sm font-medium">
          <span>
            {label} ({language === "ar_text" ? "Arabic" : "English"})
          </span>
          <textarea
            className={fieldClass}
            dir={language === "ar_text" ? "rtl" : "ltr"}
            rows={3}
            required={required}
            value={value[language]}
            onChange={(event) =>
              onChange({ ...value, [language]: event.target.value })
            }
          />
        </label>
      ))}
    </div>
  );
}

export default function AdhkarAdmin() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [categoryId, setCategoryId] = useState<number>();
  const [topicId, setTopicId] = useState<number>();
  const [editing, setEditing] = useState<{
    level: "category" | "topic" | "dua";
    id: number;
  }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const beforeEditing = useRef<Catalog | null>(null);
  const lastId = useRef(0);

  async function load() {
    setLoading(true);
    setError("");
    const result = await getRequest(endpoint);
    if (result?.success && result.data) {
      setCatalog(result.data);
    } else setError("Could not load the Adhkar catalog.");
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  if (loading || !catalog)
    return (
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-primary">Adhkar</h1>
        {loading ? (
          <p role="status">Loading Adhkar…</p>
        ) : (
          <>
            <p role="alert">{error}</p>
            <Button onClick={() => void load()}>Retry</Button>
          </>
        )}
      </div>
    );

  const category = catalog.categories.find((item) => item.id === categoryId);
  const topics = catalog.topics.filter(
    (item) => item.categoryId === category?.id,
  );
  const topic = topics.find((item) => item.id === topicId);
  const duas = catalog.duas.filter((item) => item.subCategoryId === topic?.id);

  function nextId() {
    lastId.current = Math.max(Date.now(), lastId.current + 1);
    return lastId.current;
  }

  function update(fields: Partial<Catalog>) {
    setCatalog((current) => current && { ...current, ...fields });
  }

  async function save(next: Catalog) {
    setBusy(true);
    setError("");
    try {
      const result = await putRequest(endpoint, next);
      if (!result?.success || !result.data) {
        setError(
          result?.message ||
            result?.error ||
            "Could not save the Adhkar catalog.",
        );
        return false;
      }
      setCatalog(result.data);
      successToaster("Adhkar saved.");
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File, item: Category) {
    if (
      !/\.(png|jpe?g|webp|gif)$/i.test(file.name) ||
      !file.type.startsWith("image/")
    ) {
      setError("Choose a PNG, JPG, WebP or GIF image.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const result = await postRequest("/api/admin/adhkar/images", form);
      if (result?.success && result.data?.url) {
        update({
          categories: catalog!.categories.map((row) =>
            row.id === item.id ? { ...row, image: result.data.url } : row,
          ),
        });
      } else setError("Could not upload the category image.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(level: "category" | "topic" | "dua", id: number) {
    setBusy(true);
    try {
      const answer = await confirmationPopup(
        `Delete ${level}?`,
        level === "dua"
          ? "This dua will be permanently removed."
          : `This ${level} and its contents will be permanently removed.`,
      );
      if (!answer.isConfirmed) return;
      if (level === "dua") {
        await save({
          ...catalog!,
          duas: catalog!.duas.filter((row) => row.dua_id !== id),
        });
      } else {
        const removedTopics = new Set(
          level === "category"
            ? catalog!.topics
                .filter((item) => item.categoryId === id)
                .map((item) => item.id)
            : [id],
        );
        await save({
          ...catalog!,
          categories:
            level === "category"
              ? catalog!.categories.filter((item) => item.id !== id)
              : catalog!.categories,
          topics: catalog!.topics.filter(({ id }) => !removedTopics.has(id)),
          duas: catalog!.duas.filter(
            ({ subCategoryId }) => !removedTopics.has(subCategoryId),
          ),
        });
      }
    } finally {
      setBusy(false);
    }
  }

  function openCategory(id?: number) {
    setSearch("");
    setCategoryId(id);
    setTopicId(undefined);
    setEditing(undefined);
  }

  function openTopic(id?: number) {
    setSearch("");
    setTopicId(id);
    setEditing(undefined);
  }

  function startEditing(level: "category" | "topic" | "dua", id: number) {
    beforeEditing.current = catalog;
    setError("");
    setEditing({ level, id });
  }

  function cancelEdit() {
    setCatalog(beforeEditing.current);
    beforeEditing.current = null;
    setEditing(undefined);
    setError("");
  }

  async function finishEdit() {
    if (!catalog || busy) return;
    if (catalog === beforeEditing.current || (await save(catalog))) {
      beforeEditing.current = null;
      setEditing(undefined);
    }
  }

  function add() {
    const id = nextId();
    if (topic) {
      update({
        duas: [
          ...catalog!.duas,
          {
            dua_id: id,
            subCategoryId: topic.id,
            dua: emptyText,
            transliteration: "",
          },
        ],
      });
      startEditing("dua", id);
    } else if (category) {
      update({
        topics: [
          ...catalog!.topics,
          { id, categoryId: category.id, title: emptyText },
        ],
      });
      startEditing("topic", id);
    } else {
      update({
        categories: [
          ...catalog!.categories,
          {
            id,
            title: emptyText,
            image: "",
          },
        ],
      });
      startEditing("category", id);
    }
  }

  function swap<T>(items: T[], first: T, second: T) {
    return items.map((item) =>
      item === first ? second : item === second ? first : item,
    );
  }

  async function move(index: number, direction: -1 | 1) {
    if (!catalog || busy || search.trim()) return;
    if (topic) {
      const first = duas[index];
      const second = duas[index + direction];
      if (first && second)
        await save({ ...catalog, duas: swap(catalog.duas, first, second) });
    } else if (category) {
      const first = topics[index];
      const second = topics[index + direction];
      if (first && second)
        await save({ ...catalog, topics: swap(catalog.topics, first, second) });
    }
  }

  const level = topic ? "dua" : category ? "topic" : "category";
  const rows = topic
    ? duas.map((item) => ({
        id: item.dua_id,
        text: item.dua,
        subtitle: item.reference?.en_text,
        comment: item.comment?.trim(),
        keywords: [item.transliteration, item.reference?.ar_text ?? ""],
      }))
    : category
      ? topics.map((item) => ({
          id: item.id,
          text: item.title,
          subtitle: `${catalog.duas.filter((dua) => dua.subCategoryId === item.id).length} duas`,
        }))
      : catalog.categories.map((item) => ({
          id: item.id,
          text: item.title,
          image: item.image,
          subtitle: `${catalog.topics.filter((entry) => entry.categoryId === item.id).length} topics`,
        }));
  const normalize = (text: string) =>
    text
      .normalize("NFC")
      .replace(/\u0640|[\u064b-\u065f]|\u0670/gu, "")
      .toLocaleLowerCase()
      .trim();
  const query = normalize(search);
  const matches = (fields: string[]) =>
    fields.some((field) => normalize(field).includes(query));
  const visibleRows = rows.filter((row) =>
    matches([
      row.text.en_text,
      row.text.ar_text,
      row.subtitle ?? "",
      ...("keywords" in row ? (row.keywords ?? []) : []),
    ]),
  );
  const matchingDuas =
    query && !topic
      ? catalog.duas.filter(
          (item) =>
            (!category || topics.some(({ id }) => id === item.subCategoryId)) &&
            matches([
              item.dua.ar_text,
              item.dua.en_text,
              item.transliteration,
              item.reference?.ar_text ?? "",
              item.reference?.en_text ?? "",
            ]),
        )
      : [];
  const categoryToEdit =
    editing?.level === "category"
      ? catalog.categories.find((item) => item.id === editing.id)
      : undefined;
  const topicToEdit =
    editing?.level === "topic"
      ? topics.find((item) => item.id === editing.id)
      : undefined;
  const duaToEdit =
    editing?.level === "dua"
      ? duas.find((item) => item.dua_id === editing.id)
      : undefined;
  const heading =
    topic?.title.en_text || category?.title.en_text || "Categories";

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-primary">Adhkar</h1>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {!editing && category && (
          <nav
            aria-label="Adhkar navigation"
            className="flex items-center gap-2 text-sm"
          >
            <button
              type="button"
              onClick={() => openCategory()}
              className="font-medium text-primary"
            >
              Categories
            </button>
            <ChevronRight size={14} aria-hidden />
            {topic ? (
              <button
                type="button"
                onClick={() => openTopic()}
                className="font-medium text-primary"
              >
                {category.title.en_text || "Category"}
              </button>
            ) : (
              <span aria-current="page">
                {category.title.en_text || "Category"}
              </span>
            )}
            {topic && (
              <>
                <ChevronRight size={14} aria-hidden />
                <span aria-current="page">
                  {topic.title.en_text || "Topic"}
                </span>
              </>
            )}
          </nav>
        )}
        {editing && (
          <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Edit {editing.level}</h2>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={cancelEdit}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  isLoading={busy}
                  onClick={() => void finishEdit()}
                >
                  Done
                </Button>
              </div>
            </div>
            {categoryToEdit && (
              <>
                <LocalizedFields
                  label="Category title"
                  value={categoryToEdit.title}
                  onChange={(title) =>
                    update({
                      categories: catalog.categories.map((row) =>
                        row.id === categoryToEdit.id ? { ...row, title } : row,
                      ),
                    })
                  }
                />
                <CategoryImage
                  key={categoryToEdit.image}
                  path={categoryToEdit.image}
                />
                <label className="block w-fit space-y-2 text-sm font-medium">
                  <span className="block">
                    {categoryToEdit.image
                      ? "Replace category image"
                      : "Category image (optional)"}
                  </span>
                  <span className="inline-flex cursor-pointer rounded-lg border border-primary bg-primary px-4 py-2 font-semibold text-white hover:opacity-90 focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
                    Choose file
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.gif"
                      className="sr-only"
                      disabled={busy}
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        if (file) void upload(file, categoryToEdit);
                        event.currentTarget.value = "";
                      }}
                    />
                  </span>
                </label>
                {categoryToEdit.image && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-red-600"
                    onClick={() =>
                      update({
                        categories: catalog.categories.map((row) =>
                          row.id === categoryToEdit.id
                            ? { ...row, image: "" }
                            : row,
                        ),
                      })
                    }
                  >
                    Remove image
                  </Button>
                )}
              </>
            )}
            {topicToEdit && (
              <LocalizedFields
                label="Topic title"
                value={topicToEdit.title}
                onChange={(title) =>
                  update({
                    topics: catalog.topics.map((row) =>
                      row.id === topicToEdit.id ? { ...row, title } : row,
                    ),
                  })
                }
              />
            )}
            {duaToEdit && (
              <>
                <LocalizedFields
                  label="Dua"
                  value={duaToEdit.dua}
                  onChange={(text) =>
                    update({
                      duas: catalog.duas.map((row) =>
                        row.dua_id === duaToEdit.dua_id
                          ? { ...row, dua: text }
                          : row,
                      ),
                    })
                  }
                />
                <Input
                  label="Transliteration"
                  value={duaToEdit.transliteration}
                  onChange={(event) =>
                    update({
                      duas: catalog.duas.map((row) =>
                        row.dua_id === duaToEdit.dua_id
                          ? { ...row, transliteration: event.target.value }
                          : row,
                      ),
                    })
                  }
                />
                <LocalizedFields
                  label="Reference"
                  value={duaToEdit.reference ?? emptyText}
                  required={false}
                  onChange={(reference) =>
                    update({
                      duas: catalog.duas.map((row) =>
                        row.dua_id === duaToEdit.dua_id
                          ? { ...row, reference }
                          : row,
                      ),
                    })
                  }
                />
                <label className="block space-y-1 text-sm font-medium">
                  <span>Admin comment</span>
                  <textarea
                    className={fieldClass}
                    dir="auto"
                    rows={3}
                    maxLength={2000}
                    value={duaToEdit.comment ?? ""}
                    onChange={(event) =>
                      update({
                        duas: catalog.duas.map((row) =>
                          row.dua_id === duaToEdit.dua_id
                            ? { ...row, comment: event.target.value }
                            : row,
                        ),
                      })
                    }
                  />
                </label>
              </>
            )}
          </section>
        )}
        {!editing && (
          <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">{heading}</h2>
                {category && (
                  <p className="text-sm text-gray-500">
                    {topic ? "Duas" : "Topics"}
                  </p>
                )}
              </div>
              <Button size="sm" variant="secondary" onClick={add}>
                Add {level}
              </Button>
            </div>
            <Input
              aria-label="Search Adhkaar"
              placeholder="Search Arabic or English"
              type="search"
              dir="auto"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              rightElement={
                <Search size={16} aria-hidden className="text-gray-500" />
              }
            />
            {matchingDuas.length > 0 && (
              <section className="space-y-2">
                <h3 className="font-semibold">
                  Matching duas ({matchingDuas.length})
                </h3>
                <ul className="divide-y divide-gray-100">
                  {matchingDuas.map((item) => {
                    const parent = catalog.topics.find(
                      ({ id }) => id === item.subCategoryId,
                    );
                    if (!parent) return null;
                    return (
                      <li key={item.dua_id}>
                        <button
                          type="button"
                          className="w-full rounded-lg p-2 text-left hover:bg-gray-50"
                          onClick={() => {
                            setCategoryId(parent.categoryId);
                            setTopicId(parent.id);
                            setSearch("");
                            startEditing("dua", item.dua_id);
                          }}
                        >
                          <span className="block font-medium">
                            {parent.title.en_text || parent.title.ar_text}
                          </span>
                          <span className="block line-clamp-2 text-sm">
                            {item.dua.en_text}
                          </span>
                          <bdi lang="ar" className="block line-clamp-2 text-sm">
                            {item.dua.ar_text}
                          </bdi>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {visibleRows.length === 0 && matchingDuas.length === 0 && (
              <p className="py-5 text-sm text-gray-500">
                {query
                  ? "No matching results."
                  : `No ${topic ? "duas" : category ? "topics" : "categories"} yet.`}
              </p>
            )}
            <ul className="grid gap-3 lg:grid-cols-2">
              {visibleRows.map((row, index) => (
                <li
                  key={row.id}
                  className="flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-gray-200 bg-white p-3 shadow-sm"
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left hover:bg-gray-50"
                    onClick={() =>
                      topic
                        ? startEditing(level, row.id)
                        : category
                          ? openTopic(row.id)
                          : openCategory(row.id)
                    }
                  >
                    {"image" in row && typeof row.image === "string" && (
                      <CategoryImage key={row.image} path={row.image} />
                    )}
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="block font-medium text-gray-900">
                        {row.text.en_text ||
                          (row.text.ar_text ? "" : `New ${level}`)}
                      </span>
                      {row.text.ar_text && (
                        <bdi lang="ar" className="block text-sm text-gray-700">
                          {row.text.ar_text}
                        </bdi>
                      )}
                      {row.subtitle && (
                        <span className="block text-xs text-gray-500">
                          {row.subtitle}
                        </span>
                      )}
                    </span>
                    {!topic && (
                      <ChevronRight
                        size={18}
                        className="shrink-0 text-gray-400"
                        aria-hidden
                      />
                    )}
                  </button>
                  {"comment" in row && row.comment && (
                    <div className="mx-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-gray-800">
                      <div className="font-medium">Admin comment</div>
                      <p dir="auto" className="whitespace-pre-wrap break-words">
                        {row.comment}
                      </p>
                    </div>
                  )}
                  <div className="flex flex-wrap justify-end gap-1 border-t border-gray-100 pt-2">
                    {category && !query && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={index === 0}
                          aria-label={`Move ${level} up`}
                          title="Move up"
                          onClick={() => void move(index, -1)}
                        >
                          <ArrowUp size={16} aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={index === visibleRows.length - 1}
                          aria-label={`Move ${level} down`}
                          title="Move down"
                          onClick={() => void move(index, 1)}
                        >
                          <ArrowDown size={16} aria-hidden />
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => startEditing(level, row.id)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-600"
                      onClick={() => void remove(level, row.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </fieldset>
    </div>
  );
}
