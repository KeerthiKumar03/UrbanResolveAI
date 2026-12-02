# UrbanResolve AI - Project Rules & Guidelines

These foundational rules must be strictly adhered to throughout the entire development lifecycle of **UrbanResolve AI**:

1. **Build one module at a time** – Never attempt to implement multiple subsystems simultaneously. Focus on completing, integrating, and validating a single module before moving to the next.
2. **Do not unnecessarily modify working modules** – Once a component or module is verified and stable, avoid refactoring or altering its behavior unless required for bug fixes or explicitly planned integrations.
3. **Do not delete existing functionality without explaining why** – Always provide clear rationale in code reviews, commit messages, and documentation when removing or deprecating code.
4. **Test every feature after implementation** – No feature is complete without manual and/or automated verification of its endpoints, UI states, and data flows.
5. **Keep frontend, backend, and AI service separate** – Maintain strict separation of concerns across the three services (`client`, `server`, `ai-service`). They must be able to run independently and communicate only over well-defined APIs.
6. **Never hard-code passwords, API keys, or secrets** – Always use environment variables (`.env` files) and include `.env.example` templates for configuration.
7. **Use environment variables for configuration** – Service URLs, port numbers, database connection strings, and third-party credentials must be configurable via `.env`.
8. **Do not claim an AI model is trained unless a trained model actually exists** – Be transparent about model state, weights, datasets, training metrics, and accuracy. Placeholders and mocked inference must be clearly designated as such.
9. **Google Street View integration policy** – If Google Street View is used in future modules, it must be treated only as supporting evidence for location context and historical reference, not as guaranteed real-time evidence.
10. **Keep the project practical for a final-year college project** – Prioritize clean architecture, reliability, demonstrable workflows, and thorough documentation over unnecessary architectural bloat.
11. **Avoid unnecessary complexity** – Strive for simple, maintainable, readable code and modular abstractions.
