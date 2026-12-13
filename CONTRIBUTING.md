# Contributing

Thank you for helping. Bug reports, fixes and improvements are all welcome.

## Reporting a bug

Open an issue and include:
- what you pressed or loaded, step by step;
- what the display showed and what you expected (a real HP-41CX's behaviour is the reference);
- browser and version, and whether you use the extension or `HP41CX.html`;
- if a program is involved, its listing (Programs → Copy).

Please **never attach ROM images**. They are HP's copyrighted software.

## Making a change

1. Fork the repository and create a branch.
2. Keep to the existing style: plain JavaScript (no build step, no dependencies), two-space indent, small functions.
3. Run the suites; all must pass:
   ```bash
   python scripts/build.py
   node tests/run-tests.js
   node tests/prog-tests.js
   python tests/browser_test.py      # needs Playwright + Chrome
   python tests/stress_browser.py 3
   python tests/ext_test.py
   ```
   Set `HP41_ROM` to your own `41cx.mod`. See [docs/BUILDING-AND-TESTING.md](docs/BUILDING-AND-TESTING.md).
4. For changes to emulation, add a check to `tests/run-tests.js` that shows the real-calculator behaviour.
5. Update `CHANGELOG.md` and, if behaviour visible to users changes, `docs/user-guide.html`.
6. Open a pull request describing what changed and how you tested it.

By contributing you agree that your contribution is licensed under GPL-3.0-only, the project licence.

## Code of conduct

Be courteous and constructive. Harassment or personal attacks are not tolerated; maintainers may remove such content and block participants.
