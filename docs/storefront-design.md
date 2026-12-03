# A&A storefront design

The visual reference is the customer's BioForge screenshot, part of [Phenomenon Studio's BioForge concept](https://dribbble.com/shots/26850448-Biotech-Website-Design-BioForge). The A&A implementation is original; it does not reuse that design's brand, source code, artwork, or solar imagery.

- Use a dark slate canvas, a floating smoky-glass navigation bar, and warm amber for the primary action. Keep feature search in the upper-left and show the directory on focus, before the customer has to type.
- A photographic stage pairs a compact service chooser with a large picture. Choosing a service updates the picture, useful details, and the route the action opens. The photography illustrates the type of service, not A&A's premises or equipment.
- Secondary pages keep the materials and colour system but give the forms priority. Filter results, file selection, validation, and order progress give functional feedback rather than decorative animations. Keep the full customer flow usable with keyboard, touch, and reduced motion.
- Photography is self-hosted; see [photo credits](./image-credits.md). Customer documents and payment details do not go to photography providers. Preview and production protections still apply.

The service gallery adapts the uploaded Open Intelligent UI Pressable Grid with the OpenUI React renderer. The bundled program selects among five local photographs and service routes. Its controls run in the browser without an inference key. The template license is in `frontend/src/openui/LICENSE`.
