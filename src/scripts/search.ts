type Catalog = {
  countries: { name: string }[];
};

async function loadCatalog(): Promise<Catalog> {
  const response = await fetch("/data/catalog.json");
  if (!response.ok) throw new Error("Country catalog unavailable");
  return response.json();
}

function bindSearch(countries: string[]) {
  const input = document.getElementById("country-search") as HTMLInputElement | null;
  const results = document.getElementById("country-results");
  if (!input || !results) return;

  const render = () => {
    const query = input.value.trim().toLowerCase();
    if (!query) {
      results.classList.remove("open");
      results.replaceChildren();
      return;
    }
    const matches = countries
      .filter((name) => name.toLowerCase().startsWith(query))
      .concat(countries.filter((name) => !name.toLowerCase().startsWith(query) && name.toLowerCase().includes(query)))
      .slice(0, 8);
    results.replaceChildren();
    if (!matches.length) {
      const empty = document.createElement("div");
      empty.className = "search-empty";
      empty.textContent = "No countries found";
      results.appendChild(empty);
    } else {
      for (const name of matches) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "search-item";
        button.textContent = name;
        button.addEventListener("click", () => {
          window.location.href = `/?country=${encodeURIComponent(name)}#country-panel`;
        });
        results.appendChild(button);
      }
    }
    results.classList.add("open");
  };

  input.addEventListener("input", render);
  input.addEventListener("focus", render);
  document.addEventListener("click", (event) => {
    if (!results.contains(event.target as Node) && event.target !== input) {
      results.classList.remove("open");
    }
  });
}

loadCatalog()
  .then((catalog) => bindSearch(catalog.countries.map((country) => country.name).sort()))
  .catch((error) => console.error(error));
