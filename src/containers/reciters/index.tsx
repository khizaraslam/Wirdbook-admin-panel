import { useEffect, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import AdminAction from "@/components/ui/AdminAction";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import BooksTable from "@/containers/books/components/BooksTable";
import type { BookDTO } from "@/utils/helpers/models/books/book.dto";
import { getRequest, postRequest, putRequest } from "@/utils/helpers/common/http-methods";

type ReciterType = "word_by_word" | "verse_wise";
type ReciterFiles = Record<ReciterType, BookDTO[]>;
const endpoint = "/api/admin/reciters";
const labels = { word_by_word: "Word-by-word", verse_wise: "Verse-wise (Ayah)" } as const;

export default function Reciters() {
  const [type, setType] = useState<ReciterType>("word_by_word");
  const [files, setFiles] = useState<ReciterFiles>({ word_by_word: [], verse_wise: [] });
  const [editor, setEditor] = useState<{ filename?: string; type: ReciterType }>();
  const [file, setFile] = useState<File>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");

  async function loadFiles() {
    setLoading(true);
    try {
      const response = await getRequest(endpoint);
      if (!response?.success) throw new Error("Could not load reciter files.");
      const data = response.data;
      const wordByWord = data?.word_by_word ?? data?.simple;
      const verseWise = data?.verse_wise;
      if (!Array.isArray(wordByWord) || !Array.isArray(verseWise)) {
        throw new Error("Unexpected reciter files response.");
      }
      setFiles({ word_by_word: wordByWord, verse_wise: verseWise });
      setError("");
    } catch {
      setError("Could not load reciter files.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadFiles(); }, []);

  function openEditor(filename?: string) {
    setFile(undefined);
    setFileError("");
    setEditor({ type, filename });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || saving) return;
    if (!file || !/\.db$/i.test(file.name) || file.size > 50 * 1024 * 1024) {
      setFileError("Choose a SQLite .db file up to 50 MB.");
      return;
    }
    setSaving(true);
    setFileError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const target = `${endpoint}/${editor.type}`;
      const response = editor.filename
        ? await putRequest(`${target}/${encodeURIComponent(editor.filename)}`, form)
        : await postRequest(target, form);
      if (!response?.success) throw new Error(response?.message || "Could not save the reciter file.");
      setEditor(undefined);
      await loadFiles();
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Could not save the reciter file.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Quran Reciters</h1>
        <AdminAction action="create">
          <Button variant="primary" leftIcon={<Plus size={18} />} onClick={() => openEditor()}>
            Add reciter database
          </Button>
        </AdminAction>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" aria-label="Reciter category">
        {(Object.keys(labels) as ReciterType[]).map((key) => (
          <Button key={key} variant={type === key ? "primary" : "outline"}
            aria-pressed={type === key} onClick={() => setType(key)}>
            {labels[key]}
          </Button>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 text-red-600">{error}</p>}
      {loading ? (
        <p role="status" className="mt-4 text-gray-600">Loading reciter databases…</p>
      ) : files[type].length > 0 ? (
        <BooksTable title={`${labels[type]} reciter databases`} items={files[type]}
          onUpdate={(item) => openEditor(item.filename)} />
      ) : !error && (
        <p className="mt-4 text-gray-600">No reciter databases in this category.</p>
      )}

      {editor && (
        <Modal isOpen onClose={() => { if (!saving) setEditor(undefined); }}
          title={editor.filename ? "Update reciter database" : "Add reciter database"}>
          <form className="space-y-4" onSubmit={save}>
            <p className="text-sm text-gray-600">{labels[editor.type]}</p>
            {editor.filename && <p className="break-all text-sm">{editor.filename}</p>}
            <label className="block space-y-2 text-sm font-medium">
              <span>SQLite database (.db)</span>
              <input type="file" accept=".db" disabled={saving}
                className="block max-w-full file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-white"
                onChange={(event) => setFile(event.currentTarget.files?.[0])} />
            </label>
            {fileError && <p role="alert" className="text-sm text-red-600">{fileError}</p>}
            <Button type="submit" variant="primary" isLoading={saving}>
              {editor.filename ? "Replace file" : "Upload file"}
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
