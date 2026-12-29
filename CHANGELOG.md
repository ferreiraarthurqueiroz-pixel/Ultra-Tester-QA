# Ultra Tester QA v0.7.0

Check a trusted local HTTP service with one read-only GET. The same field and type checks run against Node.js and Python services in CI.

~~~sh
ultra-qa api --url http://127.0.0.1:3000/api/user --require user.id:number --require user.name:string
~~~

- Distinguish a missing field or wrong type from a blocked request.
- Review JSON and Markdown evidence with one-based field positions. Reports omit URLs, headers, field names and response bodies.
- Requests stay on loopback with a five-second deadline and a 1 MiB response limit.

Verify the archive against SHA256SUMS before installation. [Installation](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/blob/v0.7.0/docs/setup.md) · [Contract syntax and limits](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/blob/v0.7.0/docs/guide.md#api-contracts)
