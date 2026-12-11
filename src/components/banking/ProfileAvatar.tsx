export function ProfileAvatar({ photo, name, className = "" }: { photo?: string | null; name: string; className?: string }) {
  if (photo) return <img className={className} src={photo} alt="Profile photo" />;
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "U";
  return <span className={`bank-profile-initials ${className}`} role="img" aria-label={`${name || "User"} profile`}>{initials}</span>;
}
