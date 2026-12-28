import { Avatar } from "./Extras";

/** Profile photo when the professional has one (served via the public photo endpoint), else initials. */
export function ProfessionalAvatar({ p, size = "size-12" }) {
  if (!p.hasPhoto) return <Avatar name={p.name} size={size} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- redirects to a short-lived signed URL; next/image cannot optimise that
    <img
      src={`/api/professionals/${p.slug}/photo`}
      alt={`Photo of ${p.name}`}
      className={`${size} shrink-0 rounded-full object-cover`}
      loading="lazy"
      width={96}
      height={96}
    />
  );
}
