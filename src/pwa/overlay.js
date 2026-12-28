/** Show waiting changes on top of the saved copy, so that what was done offline is visible at once. */
export function withPending(data, ops) {
  if (!data) return data;
  let { tasks = [], requests, documents = [] } = data;
  for (const { content, state } of ops) {
    if (state !== "waiting") continue;
    const { path, method, body = {} } = content.request;
    const task = path.match(/^\/api\/tasks\/([\w-]+)(\/checklist)?$/);
    if (path === "/api/tasks" && method === "POST")
      tasks = [
        {
          status: "TODO",
          priority: "MEDIUM",
          assigneeName: null,
          ...body,
          clientName: data.clients?.find(([id]) => id === body.clientRecordId)?.[1] ?? null,
          checklist: (body.checklist ?? []).map((title) => ({ title, done: false })),
          pending: true,
        },
        ...tasks,
      ];
    else if (task && method === "PATCH")
      tasks = tasks.map((t) => {
        if (t.id !== task[1]) return t;
        if (!task[2]) return { ...t, ...(body.status && { status: body.status }), pending: true };
        const checklist = t.checklist.map((i, n) => (n === body.index ? { ...i, done: body.done } : i));
        return { ...t, checklist, pending: true };
      });
    else if (content.upload) {
      const request = path.match(/^\/api\/portal\/document-requests\/([\w-]+)\/fulfil$/);
      if (request)
        requests = requests?.map((r) =>
          r.id === request[1] ? { ...r, pending: true, file: content.upload.name } : r,
        );
      else if (path === "/api/documents")
        documents = [
          {
            id: content.upload.name + documents.length,
            name: content.upload.name,
            category: body.category ?? "OTHER",
            with: data.clients?.find(([id]) => id === body.clientRecordId)?.[1] ?? "Practice files",
            pending: true,
          },
          ...documents,
        ];
    }
  }
  return { ...data, tasks, requests, documents };
}
