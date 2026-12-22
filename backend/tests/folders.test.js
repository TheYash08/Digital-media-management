const { as } = require('./helpers');

const stamp = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

describe('client files: cards, folders and subfolders', () => {
  let client;
  beforeAll(async () => {
    const owner = await as('owner');
    client = (await owner.post('/api/clients').send({ name: `Folder Test ${stamp()}` })).body.client;
  });
  afterAll(async () => {
    const owner = await as('owner');
    if (client) await owner.delete(`/api/clients/${client.id}`);
  });

  test('every client gets a card, plus General', async () => {
    const emp = await as('employee');
    const res = await emp.get('/api/files/spaces');
    expect(res.status).toBe(200);
    expect(res.body.spaces[0]).toMatchObject({ clientId: null, name: 'General' });
    expect(res.body.spaces.some((s) => s.clientId === client.id)).toBe(true);
  });

  test('folders nest, files go into them, and the whole team shares them', async () => {
    const owner = await as('owner');
    const emp = await as('employee');

    const top = (await owner.post('/api/files/folders').send({ clientId: client.id, name: 'Raw footage' })).body.folder;
    expect(top).toMatchObject({ clientId: client.id, parentId: null, name: 'Raw footage' });
    // An editor can make a subfolder too.
    const sub = await emp.post('/api/files/folders').send({ parentId: top.id, name: 'Day 1' });
    expect(sub.status).toBe(201);
    expect(sub.body.folder).toMatchObject({ clientId: client.id, parentId: top.id });

    // Same name twice in one place is refused, in any letter case.
    expect((await owner.post('/api/files/folders').send({ clientId: client.id, name: 'raw FOOTAGE' })).status).toBe(409);

    // An editor adds a link into the subfolder; the owner sees it there.
    const link = await emp.post('/api/files/link').send({ url: 'https://drive.example.com/day1', name: 'Day 1 cards', folderId: sub.body.folder.id });
    expect(link.status).toBe(201);
    expect(link.body.file).toMatchObject({ clientId: client.id, folderId: sub.body.folder.id });

    const inside = await owner.get('/api/files/browse').query({ folderId: sub.body.folder.id });
    expect(inside.body.files.map((f) => f.id)).toContain(link.body.file.id);
    expect(inside.body.path.map((p) => p.name)).toEqual(['Raw footage', 'Day 1']);

    const atTop = await emp.get('/api/files/browse').query({ clientId: client.id });
    expect(atTop.body.folders.find((d) => d.id === top.id)).toMatchObject({ folderCount: 1, fileCount: 0 });

    // A folder can't move inside itself.
    expect((await owner.patch(`/api/files/folders/${top.id}`).send({ parentId: sub.body.folder.id })).status).toBe(400);

    // Move the file up to the client's top level.
    const moved = await owner.patch(`/api/files/${link.body.file.id}`).send({ folderId: null });
    expect(moved.status).toBe(200);
    expect(moved.body.file.folderId).toBeNull();

    // Deleting a folder keeps what was in it: the subfolder moves up.
    const other = await as('otherEmployee');
    expect((await other.delete(`/api/files/folders/${top.id}`)).status).toBe(403);
    const del = await owner.delete(`/api/files/folders/${top.id}`);
    expect(del.status).toBe(200);
    expect(del.body.subfolders).toBe(1);
    const after = await owner.get('/api/files/browse').query({ clientId: client.id });
    expect(after.body.folders.map((d) => d.name)).toContain('Day 1');
    expect(after.body.files.map((f) => f.id)).toContain(link.body.file.id);

    await owner.delete(`/api/files/${link.body.file.id}`);
  });
});
