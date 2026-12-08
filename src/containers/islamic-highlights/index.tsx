import {
  highlightTextSimilarity,
  normalizeHighlightText,
} from "./normalize-highlight-text";
import { useAdminAction } from "@/utils/helpers/admin-action-context";
import AdminAction from "@/components/ui/AdminAction";
import React, { useEffect, useState } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Plus, Sparkles, Tag } from "lucide-react";
import Button from "@/components/ui/Button";
import SortableHighlightItem from "./components/SortableHighlightItem";
import AddHighlightModal from "./components/AddHighlightModal";
import EditHighlightModal from "./components/EditHighlightModal";
import HighlightPreviewModal from "./components/HighlightPreviewModal";
import ManageHighlightTagsModal from "./components/ManageHighlightTagsModal";
import useIslamicHighlights from "./useHooks";
import type { IslamicHighlightTagDTO } from "@/utils/helpers/models/islamic-highlights/islamic-highlight-tag.dto";
import type {
  IslamicHighlightDTO,
  IslamicHighlightTimeSlot,
} from "@/utils/helpers/models/islamic-highlights/islamic-highlight.dto";
import { confirmationPopup } from "@/utils/helpers/common/alert-service";
import CustomMessageDisplay from "@/components/data-not-found";
import useStore from "@/hooks/useStore";

const searchHistoryKey = "islamic-highlights-search-history";
const searchHistoryLimit = 10;

function readSearchHistory(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(searchHistoryKey) ?? "[]");
    return Array.isArray(stored)
      ? stored.filter((term): term is string => typeof term === "string").slice(0, searchHistoryLimit)
      : [];
  } catch {
    return [];
  }
}

function rememberSearch(term: string) {
  const query = normalizeHighlightText(term);
  const previous = readSearchHistory();
  if (!query) return previous;
  const next = [
    term.trim(),
    ...previous.filter((entry) => normalizeHighlightText(entry) !== query),
  ].slice(0, searchHistoryLimit);
  try {
    localStorage.setItem(searchHistoryKey, JSON.stringify(next));
  } catch {
    // Search remains available when browser storage is disabled.
  }
  return next;
}

type TimeSlotFilter = "all" | IslamicHighlightTimeSlot;

const TIME_SLOT_FILTERS: { value: TimeSlotFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "whole_day", label: "Whole day" },
  { value: "morning", label: "Morning" },
  { value: "evening", label: "Evening" },
];

const IslamicHighlights = () => {
  const {
    getAllHighlights,
    createHighlight,
    updateHighlight,
    reorderHighlights,
    deleteHighlight,
    getAllTags,
    createTag,
    updateTag,
    deleteTag,
  } = useIslamicHighlights();
  const { isLoading } = useStore();

  const [search, setSearch] = useState("");
  const [searchHistory, setSearchHistory] = useState(readSearchHistory);
  const [data, setData] = useState<IslamicHighlightDTO[]>([]);
  const [tags, setTags] = useState<IslamicHighlightTagDTO[]>([]);
  const [timeSlotFilter, setTimeSlotFilter] = useState<TimeSlotFilter>("all");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isTagsModalOpen, setIsTagsModalOpen] = useState(false);
  const [editing, setEditing] = useState<IslamicHighlightDTO | null>(null);
  const [previewing, setPreviewing] = useState<IslamicHighlightDTO | null>(
    null,
  );

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const refreshList = () => getAllHighlights(setData);
  const refreshTags = () => getAllTags(setTags);

  useEffect(() => {
    refreshList();
    refreshTags();
  }, []);

  useEffect(() => {
    if (!normalizeHighlightText(search)) return;
    const timer = window.setTimeout(() => setSearchHistory(rememberSearch(search)), 1200);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = normalizeHighlightText(search);
  const searchSuggestions = query
    ? searchHistory
        .filter((term) => {
          const normalized = normalizeHighlightText(term);
          return normalized !== query && normalized.startsWith(query);
        })
        .slice(0, 5)
    : [];
  const matchingFilters = data.filter((item) => {
    const matchesTime = timeSlotFilter === "all" || item.timeSlot === timeSlotFilter;
    const matchesTag = tagFilter === "all" || item.tagId === tagFilter;
    return matchesTime && matchesTag;
  });
  const filteredData = query
    ? matchingFilters
        .map((item) => {
          const score = Math.max(
            ...[item.message.ar, item.message.en, item.source.ar, item.source.en]
              .map((text) => {
                const normalized = normalizeHighlightText(text ?? "");
                if (normalized === query) return 2;
                if (normalized.includes(query)) return 1;
                return highlightTextSimilarity(query, text ?? "");
              }),
          );
          return { item, score };
        })
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score)
        .map(({ item }) => item)
    : matchingFilters;

  const canReorder = useAdminAction("edit");
  const handleDragEnd = async (event: DragEndEvent) => {
    if (!canReorder || query) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const visibleItems = filteredData;
    const oldIndex = visibleItems.findIndex((item) => item.id === active.id);
    const newIndex = visibleItems.findIndex((item) => item.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reorderedVisible = arrayMove(visibleItems, oldIndex, newIndex);

    let visibleIndex = 0;
    const newItems = data.map((item) => {
      const matchesTime =
        timeSlotFilter === "all" || item.timeSlot === timeSlotFilter;
      const matchesTag = tagFilter === "all" || item.tagId === tagFilter;
      const isInFilter = matchesTime && matchesTag;
      if (!isInFilter) return item;
      const next = reorderedVisible[visibleIndex++];
      return { ...next, indexOrder: visibleIndex - 1 };
    });

    const withOrder = newItems.map((item, index) => ({
      ...item,
      indexOrder: index,
    }));
    setData(withOrder);
    await reorderHighlights(withOrder.map((i) => i.id));
  };

  const handleToggleEnabled = async (id: string, enabled: boolean) => {
    const formData = new FormData();
    formData.append("isEnabled", enabled ? "true" : "false");
    const ok = await updateHighlight(id, formData, "patch");
    if (ok) refreshList();
  };

  const handleDelete = async (id: string) => {
    const result = await confirmationPopup(
      "Delete this Islamic Highlight? Linked media will be removed.",
    );
    if (result.isConfirmed) {
      await deleteHighlight(id, setData, data);
    }
  };

  const maxOrder =
    data.length > 0 ? Math.max(...data.map((h) => h.indexOrder)) + 1 : 0;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-4xl font-bold text-primary">
            Islamic Highlights
          </h1>
          <p className="text-muted mt-2">
            Schedule verses, hadith, or wisdom with optional audio and images
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AdminAction action={["create", "edit", "delete"]}>
            <Button
              variant="secondary"
              leftIcon={<Tag size={18} />}
              className="rounded-md px-4 py-2.5"
              onClick={() => setIsTagsModalOpen(true)}
            >
              Manage Tags
            </Button>
          </AdminAction>
          <AdminAction action="create">
            <Button
              variant="primary"
              leftIcon={<Plus size={20} />}
              className="rounded-md px-5 py-2.5 btn-primary"
              onClick={() => setIsModalOpen(true)}
            >
              Add Highlight
            </Button>
          </AdminAction>
        </div>
      </div>

      <div className="bg-primary-light rounded-2xl p-8 mt-10 shadow-sm">
        <h2 className="text-xl font-bold text-gray-900 mb-2">Overview</h2>
        <p className="text-muted mb-6">
          Click a highlight to preview message and play audio
        </p>
        <div className="flex items-center gap-2 text-gray-700 font-medium bg-white/50 w-fit px-4 py-2 rounded-lg border border-primary/10">
          <Sparkles size={18} className="text-primary" />
          <span>
            {filteredData.length}
            {timeSlotFilter !== "all"
              ? ` ${TIME_SLOT_FILTERS.find((tab) => tab.value === timeSlotFilter)?.label ?? ""}`
              : ""}{" "}
            highlights
            {timeSlotFilter === "all" ? ` of ${data.length}` : ""}{canReorder && " · Drag to reorder"}
          </span>
        </div>
      </div>

      <div className="mt-10 mb-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">All Highlights</h2>
          {canReorder && <p className="text-muted">Drag and drop to change display order</p>}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <select
            className="form-input w-full sm:w-48"
            value={tagFilter}
            onChange={(event) => setTagFilter(event.target.value)}
          >
            <option value="all">All tags</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.labelEn}
              </option>
            ))}
          </select>
          <div className="flex rounded-lg border border-gray-200 bg-white p-1 w-fit">
            {TIME_SLOT_FILTERS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setTimeSlotFilter(tab.value)}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
                  timeSlotFilter === tab.value
                    ? "bg-primary text-white"
                    : "text-gray-600 hover:bg-gray-50"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <label className="mb-4 block">
        <span className="sr-only">Search highlights</span>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              setSearchHistory(rememberSearch(search));
            }
          }}
          placeholder="Search Arabic or English text"
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 sm:max-w-md"
        />
      </label>
      {searchSuggestions.length > 0 && (
        <section aria-label="Recent searches" className="mb-4 max-w-md rounded-lg border border-gray-200 bg-white p-2">
          <h3 className="px-2 text-sm font-semibold text-gray-900">Recent searches</h3>
          <ul className="mt-1">
            {searchSuggestions.map((term) => (
              <li key={term}>
                <button
                  type="button"
                  dir="auto"
                  onClick={() => setSearch(term)}
                  className="block w-full rounded-md px-2 py-2 text-start text-sm text-gray-800 hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {term}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {filteredData.length > 0 ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={query ? undefined : handleDragEnd}
        >
          <SortableContext
            items={filteredData.map((h) => h.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-4">
              {filteredData.map((item) => (
                <SortableHighlightItem
                  key={item.id}
                  highlight={item}
                  showFullText={Boolean(query)}
                  onPreview={setPreviewing}
                  onEdit={setEditing}
                  onDelete={handleDelete}
                  onToggleEnabled={handleToggleEnabled}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      ) : (
        <CustomMessageDisplay
          show={!isLoading}
          title={
            query ? "No matching highlights" : data.length > 0
              ? "No Highlights in This Slot"
              : "No Highlights Found"
          }
          slogan={
            query ? "Try another search term" : data.length > 0
              ? "Try another time slot filter or add a new highlight"
              : "Add your first scheduled message to get started"
          }
          className="bg-white rounded-2xl h-[130px] shadow-sm border border-gray-100 flex justify-center items-center"
        />
      )}

      <AddHighlightModal
        highlights={data}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onAdd={async (formData) => {
          const ok = await createHighlight(formData);
          if (ok) refreshList();
          return ok;
        }}
        defaultOrder={maxOrder}
        tags={tags}
        createTag={createTag}
        onTagsRefresh={refreshTags}
      />

      <EditHighlightModal
        highlights={data}
        isOpen={!!editing}
        highlight={editing}
        onClose={() => setEditing(null)}
        onSave={async (id, formData, method) => {
          const ok = await updateHighlight(id, formData, method);
          if (ok) refreshList();
          return ok;
        }}
        tags={tags}
        createTag={createTag}
        onTagsRefresh={refreshTags}
      />

      <ManageHighlightTagsModal
        isOpen={isTagsModalOpen}
        onClose={() => setIsTagsModalOpen(false)}
        tags={tags}
        onRefresh={refreshTags}
        createTag={createTag}
        updateTag={updateTag}
        deleteTag={deleteTag}
      />

      <HighlightPreviewModal
        isOpen={!!previewing}
        highlight={previewing}
        onClose={() => setPreviewing(null)}
      />
    </div>
  );
};

export default IslamicHighlights;
