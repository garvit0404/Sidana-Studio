async function check() {
  const res = await fetch("http://127.0.0.1:3000/");
  const html = await res.text();
  console.log("HTML length:", html.length);
  console.log("Contains hero-bride:", html.includes("hero-bride"));
  console.log("Contains service-wedding:", html.includes("service-wedding"));
  console.log("Contains avatar-1:", html.includes("avatar-1"));

  const opacityMatches = html.match(/style="[^"]*opacity[^"]*"/g);
  console.log("Opacity styles count:", opacityMatches ? opacityMatches.length : 0);
  if (opacityMatches) {
    console.log("First 5 opacity styles:", opacityMatches.slice(0, 5));
  }

  const idx = html.indexOf("hero-bride");
  if (idx !== -1) {
    console.log("\n--- Hero Image SSR snippet ---");
    console.log(html.slice(Math.max(0, idx - 250), idx + 250));
  } else {
    console.log("\n--- 'hero-bride' NOT found in HTML! ---");
    // What is in the hero section?
    const h1Idx = html.indexOf("Five Decades");
    if (h1Idx !== -1) {
      console.log(html.slice(h1Idx, h1Idx + 1000));
    }
  }
}
check();
