import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";

/** Search box and dropdowns for a list. A plain GET form: every view has its own address and works without scripts. */
export function FilterBar({ action, placeholder, values, selects = [] }) {
  const active = Object.values(values).some(Boolean);
  return (
    <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
      <div className="min-w-0 flex-1 basis-60">
        <Input
          name="q"
          type="search"
          defaultValue={values.q}
          maxLength={100}
          placeholder={placeholder}
          aria-label={placeholder}
        />
      </div>
      {selects.map(({ name, label, options }) => (
        <Select key={name} name={name} defaultValue={values[name] ?? ""} aria-label={label} className="w-44!">
          <option value="">{label}</option>
          {options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      ))}
      <Button type="submit" variant="secondary">
        Search
      </Button>
      {active && (
        <Button href={action} variant="ghost">
          Clear
        </Button>
      )}
    </form>
  );
}

/** "Next page" for cursor lists. Going back is the browser's back button. */
export function NextPage({ cursor, params }) {
  if (!cursor) return null;
  const query = new URLSearchParams(Object.entries({ ...params, cursor }).filter(([, v]) => v));
  return (
    <div className="mt-4 text-center">
      <Button href={`?${query}`} variant="secondary">
        Next page
      </Button>
    </div>
  );
}
