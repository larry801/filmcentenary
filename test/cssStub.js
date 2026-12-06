// Stylesheets are loaded by Vite in the app; under Jest they only need to
// resolve.  A Proxy keeps CSS-module imports usable: `styles.card` yields
// "card" instead of undefined, so a component that reads a module class name
// still renders a class attribute.
module.exports = new Proxy({}, {get: (_target, key) => (typeof key === "string" ? key : undefined)});
