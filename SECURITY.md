# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through
[GitHub private vulnerability reporting](https://github.com/SkeLLLa/klopit/security/advisories/new).
Do not open a public issue.

Include the version shown in the app, your browser and the steps to reproduce. Never attach a real
broker statement or tax form: use made-up or anonymised data.

## Supported versions

Only the version live on <https://klopit.co.pl> and the latest release get fixes.

## Scope

kloPIT runs in your browser and keeps data in IndexedDB. The only outside host it contacts is
`api.nbp.pl`, for exchange rates. Anything that sends, exposes or destroys user data is in scope.
A wrong tax result is a normal bug: open an issue with anonymised data.
