import { istInput } from "@/lib/dates";
import { MODES } from "@/lib/format";

/** Form fields for a new appointment. `clients` and `members` are [id, name] pairs. */
export function newAppointmentFields({ clients, members, meId, startsAt }) {
  return [
    { name: "title", label: "Title", required: true, wide: true, placeholder: "e.g. GST review" },
    {
      name: "startsAt",
      label: "Starts",
      type: "datetime-local",
      required: true,
      value: istInput(startsAt),
    },
    {
      name: "endsAt",
      label: "Ends",
      type: "datetime-local",
      required: true,
      value: startsAt && istInput(+new Date(startsAt) + 30 * 60_000),
    },
    ...(clients
      ? [
          {
            name: "clientRecordId",
            label: "Client",
            type: "select",
            emptyLabel: "No client",
            nullable: true,
            options: clients,
          },
        ]
      : []),
    ...(members?.length > 1
      ? [{ name: "assigneeId", label: "With", type: "select", required: true, value: meId, options: members }]
      : []),
    ...meetingFields({ mode: "VIDEO" }),
  ];
}

export const meetingFields = (a) => [
  {
    name: "mode",
    label: "Meet by",
    type: "select",
    required: true,
    value: a.mode,
    options: Object.entries(MODES),
  },
  { name: "location", label: "Place", nullable: true, value: a.location },
  {
    name: "meetingLink",
    label: "Meeting link (https)",
    type: "url",
    nullable: true,
    wide: true,
    value: a.meetingLink,
  },
];
