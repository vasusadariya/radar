/** Re-mounts on every navigation, so each page slides in gently. */
export default function Template({ children }: { readonly children: React.ReactNode }) {
  return <div className="animate-enter">{children}</div>;
}
