import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";
import { DOCUMENT_CATEGORIES, REVIEW_STATUSES } from "@/lib/documents";

/**
 * Search form for a document list; works without JavaScript. `keep`: other query values to hold on to,
 * `counts` (category -> number) and `folders` come from the client folder being viewed.
 */
export function DocumentFilters({ values, keep = {}, counts, folders = [], clearHref, active }) {
  return (
    <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="min-w-0 flex-1 basis-52">
        <Input
          name="q"
          type="search"
          defaultValue={values.q}
          maxLength={100}
          placeholder="Document or file name"
          aria-label="Search documents"
        />
      </div>
      <Select
        name="category"
        defaultValue={values.category ?? ""}
        aria-label="Category"
        className="w-full! sm:w-48!"
      >
        <option value="">All categories</option>
        {DOCUMENT_CATEGORIES.map(([id, label]) => (
          <option key={id} value={id}>
            {counts ? `${label} (${counts[id] ?? 0})` : label}
          </option>
        ))}
      </Select>
      {folders.length > 0 && (
        <Select
          name="folder"
          defaultValue={values.folder ?? ""}
          aria-label="Folder"
          className="w-full! sm:w-44!"
        >
          <option value="">All folders</option>
          {folders.map((f) => (
            <option key={f.name} value={f.name}>
              {f.name} ({f.count})
            </option>
          ))}
        </Select>
      )}
      <Select
        name="review"
        defaultValue={values.reviewStatus ?? ""}
        aria-label="Review status"
        className="w-full! sm:w-40!"
      >
        <option value="">Any status</option>
        {REVIEW_STATUSES.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </Select>
      <Button type="submit" variant="secondary">
        Search
      </Button>
      {active && (
        <Button href={clearHref} variant="ghost">
          Clear
        </Button>
      )}
    </form>
  );
}
