type AppView = "import" | "dashboard" | "settings" | "tiktok";

type AppNavProps = {
  view: AppView;
  onChange: (view: AppView) => void;
  approvedCount?: number;
};

export function AppNav({ view, onChange, approvedCount }: AppNavProps) {
  const items: { id: AppView; label: string; badge?: number }[] = [
    { id: "import", label: "Import" },
    {
      id: "dashboard",
      label: "Dashboard",
      badge: approvedCount,
    },
    { id: "tiktok", label: "TikTok Studio" },
    { id: "settings", label: "Settings" },
  ];

  return (
    <nav
      className="flex flex-wrap gap-2"
      aria-label="Primary"
    >
      {items.map((item) => {
        const active = view === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
              active
                ? "bg-stone-900 text-white"
                : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            {item.label}
            {typeof item.badge === "number" && item.badge > 0 ? (
              <span className="ml-1.5 tabular-nums opacity-80">
                ({item.badge})
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
