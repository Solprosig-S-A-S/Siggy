import React from "react";
import "./WorkspaceRibbon.css";

const paths = {
  package: "M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5",
  cost: "M3 6h18v14H3ZM3 10h18M7 15h4",
  truck: "M2 17V5h12v12M14 9h5l3 4v4h-2M8 17h8M8 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",

  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  bell: "M18 9a6 6 0 0 0-12 0c0 5-2 6-2 8h16c0-2-2-3-2-8ZM10 20q2 3 4 0",
  inbox: "M3 13l3-9h12l3 9v7H3ZM3 13h5l2 3h4l2-3h5",
  users: "M14 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM3 20v-1a7.5 5 0 0 1 15 0v1M17 5a3 3 0 0 1 0 6m2 4q3 1 3 5",
  cloud: "M7 19a5 5 0 0 1-1-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8Z",
  person: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a6 5 0 0 1 6-5h4a6 5 0 0 1 6 5v2",
  folder: "M3 5h7l2 3h9v12H3ZM3 11h18",
  tasks: "M9 4h6v4H9ZM9 6H5v15h14V6h-4M8 14l3 3 5-6",
  calendar: "M3 5h18v16H3ZM3 10h18M8 3v4m8-4v4M8 15h2m4 0h2",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15",
  menu: "M3 6h18M3 12h18M3 18h18",
  rules: "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  right: "M9 5l7 7-7 7",
  left: "M15 5l-7 7 7 7",
  refresh: "M20 11a8 8 0 1 0-2 7M20 5v6h-6",
  text: "M4 7V4h16v3M12 4v16M8 20h8",
  image: "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 4 4 5-6 4 5M13 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z",
  page: "M5 2h9l5 5v15H5ZM14 2v6h5M9 14h6m-3-3v6",
  pages: "M8 3h12v14H8ZM4 7v14h12M11 8h6m-6 4h4",
  design: "M3 4h18v16H3ZM3 10h18m-12 0v10",
  ideas: "M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM18 2v6m-3-3h6",
  photos: "M10 17a7 7 0 1 0 0-14 7 7 0 1 0 0 14ZM15 15l6 6M5 13l4-4 2 2 2-2 3 3",
  import: "M12 15V2m-5 5 5-5 5 5M3 14v6h18v-6",
  team: "M3 4h18v13H9l-6 4ZM8 9h8m-8 4h5",
  proof: "M13 3H4v18h16v-8M9 11l3 3 9-10",
  download: "M12 2v13m-5-5 5 5 5-5M3 15v5h18v-5",
  module: "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 17.5h7m-3.5-3.5v7",
  template: "M3 4h18v16H3ZM10 4v16m0-9h11",
  analysis: "M3 3v18h18M7 6h6m-3 5h8m-4 5h7",
  history: "M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l4 2",
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  shrink: "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5",
};

export function WorkspaceIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
