import { Search, SlidersHorizontal } from "lucide-react";
import { Field, Input, Select } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { professions } from "@/config/site";
import { WEEKDAYS } from "@/lib/slots";

const sorts = [
  ["newest", "Newest"],
  ["experience", "Most experienced"],
  ["fee_low", "Fee: low to high"],
  ["fee_high", "Fee: high to low"],
];

// Keep the current value selectable even if it is not (or no longer) in the facet list
const withCurrent = (list, current) => (current && !list.includes(current) ? [current, ...list] : list);

/**
 * Plain GET form: works without JavaScript and every result page is a shareable URL.
 * Fee filters and fee sorting apply only to professionals who publish fees.
 */
export function SearchFilters({ facets, values }) {
  const advanced = ["expertise", "language", "feeMin", "feeMax", "state", "day"].some((k) => values[k]);
  return (
    <form action="/professionals#results" method="get" role="search" className="mt-6 space-y-4">
      <div className="grid grid-cols-2 gap-3 rounded-card border border-ink-200 bg-sky-50 p-4 md:grid-cols-[minmax(0,1fr)_12rem_12rem_12rem_auto] md:items-end">
        <div className="max-md:col-span-2">
          <Field id="q" label="Name, service or expertise">
            <Input id="q" name="q" defaultValue={values.q ?? ""} placeholder="e.g. GST registration" />
          </Field>
        </div>
        <Field id="profession" label="Profession">
          <Select id="profession" name="profession" defaultValue={values.profession ?? ""}>
            <option value="">Any</option>
            {professions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="category" label="Category">
          <Select id="category" name="category" defaultValue={values.category ?? ""}>
            <option value="">Any</option>
            {facets.categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="city" label="City">
          <Select id="city" name="city" defaultValue={values.city ?? ""}>
            <option value="">Anywhere</option>
            {withCurrent(facets.cities, values.city).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Button type="submit" size="lg" className="self-end max-md:h-11 max-md:px-3 md:h-10">
          <Search className="size-4" aria-hidden />
          Search
        </Button>
      </div>

      <details open={advanced} className="rounded-card border border-ink-200 bg-white">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-navy-900 marker:hidden">
          <SlidersHorizontal className="size-4" aria-hidden />
          More filters
        </summary>
        <div className="grid gap-3 border-t border-ink-100 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="expertise" label="Expertise">
            <Select id="expertise" name="expertise" defaultValue={values.expertise ?? ""}>
              <option value="">Any</option>
              {withCurrent(facets.expertise, values.expertise).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field id="language" label="Language">
            <Select id="language" name="language" defaultValue={values.language ?? ""}>
              <option value="">Any</option>
              {withCurrent(facets.languages, values.language).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field id="day" label="Can be booked on">
            <Select id="day" name="day" defaultValue={values.day ?? ""}>
              <option value="">Any day</option>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <option key={d} value={d}>
                  {WEEKDAYS[d]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="feeMin" label="Fee from (₹)" hint="Only professionals who publish fees">
            <Input
              id="feeMin"
              name="feeMin"
              type="number"
              min="0"
              step="100"
              inputMode="numeric"
              defaultValue={values.feeMin ?? ""}
            />
          </Field>
          <Field id="feeMax" label="Fee up to (₹)">
            <Input
              id="feeMax"
              name="feeMax"
              type="number"
              min="0"
              step="100"
              inputMode="numeric"
              defaultValue={values.feeMax ?? ""}
            />
          </Field>
          <Field id="sort" label="Sort by">
            <Select id="sort" name="sort" defaultValue={values.sort ?? "newest"}>
              {sorts.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3">
            <input
              type="checkbox"
              name="available"
              value="1"
              defaultChecked={Boolean(values.available)}
              className="size-4 accent-royal-600"
            />
            Only show professionals accepting new clients
          </label>
        </div>
      </details>
      {values.service && <input type="hidden" name="service" value={values.service} />}
      {values.state && <input type="hidden" name="state" value={values.state} />}
    </form>
  );
}
