import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../../../lib/api-client";

type Results = {
  workOrders: { id: string; title: string }[];
  customers: { id: string; name: string }[];
  sites: { id: string; name: string }[];
  assets: { id: string; name: string }[];
};

function GlobalSearch() {
  const [term, setTerm] = useState("");
  const search = useDeferredValue(term.trim());
  const query = useQuery({
    queryKey: ["search", search],
    queryFn: () => api.get<Results>("/search", { search }),
    enabled: search.length >= 2,
  });
  const data = query.data;
  const results = data
    ? [
        ...data.workOrders.map((r) => ({ to: `work-orders/${r.id}`, name: r.title, kind: "Job" })),
        ...data.customers.map((r) => ({ to: `customers/${r.id}`, name: r.name, kind: "Customer" })),
        ...data.sites.map((r) => ({ to: `sites/${r.id}`, name: r.name, kind: "Site" })),
        ...data.assets.map((r) => ({ to: `assets/${r.id}`, name: r.name, kind: "Asset" })),
      ]
    : [];

  return (
    <div className="global-search">
      <input
        type="search"
        aria-label="Search everything"
        placeholder="Search…"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && setTerm("")}
      />
      {search.length >= 2 && data && (
        <ul className="global-search-results">
          {results.length === 0 && <li className="ui-sub">No matches</li>}
          {results.map((result) => (
            <li key={result.to}>
              <Link to={`/app/${result.to}`} onClick={() => setTerm("")}>
                {result.name}
                <span className="ui-sub">{result.kind}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default GlobalSearch;
