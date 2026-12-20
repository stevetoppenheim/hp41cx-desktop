# Security policy

The calculator runs entirely inside the browser. It collects no data and needs only the `storage` permission. Its only network request is a single download of `41cx.mod` from raw.githubusercontent.com on first start (or when the user clicks Get the ROM for me). The file is parsed as data by the emulator, never executed as script. The background service worker only opens and focuses the calculator window.

If you find a security problem, please report it privately rather than in a public issue: use GitHub's **Report a vulnerability** button on the Security tab, or contact the maintainer through https://opey.org/opeyit. Expect an acknowledgement within a week. Fixes are released as a new version and noted in the changelog.

Supported versions: the latest release.
