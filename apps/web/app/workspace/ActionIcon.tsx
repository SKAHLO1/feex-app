const strokes = {
  next: "M4 12h16m-6-6 6 6-6 6",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5m2 6a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19",
  check: "m5 12 4.5 4.5L19 7",
  external:
    "M13 5h6v6m0-6L9 15m0-10H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4",
  refresh: "M20 5v5h-5m-11 9v-5h5m11-4a8 8 0 0 0-15-2m-1 6a8 8 0 0 0 15 2",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4",
  plus: "M12 4v16M4 12h16",
  exit: "M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M9 12h12m-5-5 5 5-5 5",
};
export function ActionIcon({ name }: { name: keyof typeof strokes }) {
  return (
    <svg className="action-icon" aria-hidden="true" viewBox="0 0 24 24">
      <path d={strokes[name]} />
    </svg>
  );
}
