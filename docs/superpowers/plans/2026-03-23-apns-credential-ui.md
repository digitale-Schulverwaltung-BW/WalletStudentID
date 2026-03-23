# APNs Credential Upload UI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow platform admins to upload, view, and activate APNs push credentials through the admin UI.

**Architecture:** Extend the admin API POST handler to accept `apple-apns` platform, then add a third credential card with upload dialog to the existing CredentialsTab component.

**Tech Stack:** Fastify (backend route), React + TanStack Query (frontend), `@fastify/multipart` (already registered)

**Spec:** `docs/superpowers/specs/2026-03-23-apns-credential-ui-design.md`

---

### Task 1: Extend admin API to accept `apple-apns` uploads

**Files:**
- Modify: `src/routes/admin-api/credentials.ts:1-140`

- [ ] **Step 1: Add `uploadApnsCredential` to imports**

In `src/routes/admin-api/credentials.ts`, update the import on line 4:

```typescript
import {
  uploadAppleCredential,
  uploadGoogleCredential,
  uploadApnsCredential,
  activatePendingCredential,
  deactivateCredential,
} from '../../services/credential.service.js';
```

- [ ] **Step 2: Parse `keyId` and `teamId` from multipart fields**

In the POST handler, add parsing for the two new fields alongside `passphrase` (around line 102-106). Update the variables declared at lines 92-94:

```typescript
let platform: string | null = null;
let passphrase: string | null = null;
let keyId: string | null = null;
let teamId: string | null = null;
let fileBuffer: Buffer | null = null;

const parts = request.parts();
for await (const part of parts) {
  if (part.type === 'file' && part.fieldname === 'file') {
    const chunks: Buffer[] = [];
    for await (const chunk of part.file) chunks.push(chunk);
    fileBuffer = Buffer.concat(chunks);
  } else if (part.type === 'field') {
    if (part.fieldname === 'platform') platform = part.value as string;
    if (part.fieldname === 'passphrase') passphrase = part.value as string;
    if (part.fieldname === 'keyId') keyId = part.value as string;
    if (part.fieldname === 'teamId') teamId = part.value as string;
  }
}
```

- [ ] **Step 3: Widen platform validation and add `apple-apns` branch**

Replace the platform validation block (lines 114-118) and add the `apple-apns` branch after the existing `apple` block (after line 134):

```typescript
if (platform !== 'apple' && platform !== 'google' && platform !== 'apple-apns') {
  return reply.code(400).send({
    error: { code: 'UNKNOWN_PLATFORM', message: 'platform must be "apple", "google", or "apple-apns"' },
  });
}
```

Update the error message in the `MISSING_PLATFORM` response (line 110) to include `apple-apns`:

```typescript
error: { code: 'MISSING_PLATFORM', message: 'platform field is required (apple|google|apple-apns)' },
```

After the `if (platform === 'apple')` block (after line 134), add:

```typescript
if (platform === 'apple-apns') {
  if (!keyId || keyId.length !== 10) {
    return reply.code(400).send({
      error: { code: 'INVALID_KEY_ID', message: 'keyId must be a 10-character string' },
    });
  }
  if (!teamId || teamId.length !== 10) {
    return reply.code(400).send({
      error: { code: 'INVALID_TEAM_ID', message: 'teamId must be a 10-character string' },
    });
  }
  const credential = await uploadApnsCredential(fastify.db, tenantId, fileBuffer, keyId, teamId);
  return reply.code(201).send({ credential });
}
```

- [ ] **Step 4: Run backend tests**

Run: `npx vitest run src/routes/admin-api/credentials`
Expected: All existing tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/routes/admin-api/credentials.ts
git commit -m "feat: accept apple-apns platform in admin API credential upload"
```

---

### Task 2: Add APNs credential card and upload dialog to admin UI

**Files:**
- Modify: `admin/src/routes/_platform/tenants.$tenantId.tsx:37-294`

- [ ] **Step 1: Widen `Credential` type and add platform label map**

Update the `Credential` interface (line 37-42):

```typescript
interface Credential {
  id: string;
  platform: 'apple' | 'google' | 'apple-apns';
  status: 'active' | 'pending' | 'previous';
  metadata: { expiresAt?: string; keyId?: string; teamId?: string } | null;
}
```

Add a label map after the `Credential` interface (around line 43):

```typescript
const PLATFORM_LABELS: Record<Credential['platform'], string> = {
  apple: 'Apple',
  google: 'Google',
  'apple-apns': 'Apple APNs',
};
```

- [ ] **Step 2: Add `extraFields` parameter to `uploadCredential`**

Update the `uploadCredential` function (lines 75-93):

```typescript
async function uploadCredential(
  tenantId: string,
  platform: string,
  file: File,
  passphrase?: string,
  extraFields?: Record<string, string>,
): Promise<unknown> {
  const token = getToken();
  const form = new FormData();
  form.append('file', file);
  form.append('platform', platform);
  if (passphrase) form.append('passphrase', passphrase);
  if (extraFields) {
    for (const [key, value] of Object.entries(extraFields)) {
      form.append(key, value);
    }
  }
  const res = await fetch(`/admin/api/tenants/${tenantId}/credentials`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token ?? ''}` },
    body: form,
  });
  if (!res.ok) throw new Error('Upload failed');
  return res.json();
}
```

- [ ] **Step 3: Add APNs state and mutation to `CredentialsTab`**

Inside the `CredentialsTab` function (after line 133), add:

```typescript
const [apnsFile, setApnsFile] = useState<File | null>(null);
const [apnsKeyId, setApnsKeyId] = useState('');
const [apnsTeamId, setApnsTeamId] = useState('');
const [apnsOpen, setApnsOpen] = useState(false);
const apnsInputRef = useRef<HTMLInputElement>(null);

const uploadApnsMutation = useMutation({
  mutationFn: () => {
    if (!apnsFile) throw new Error('No file selected');
    return uploadCredential(tenantId, 'apple-apns', apnsFile, undefined, {
      keyId: apnsKeyId,
      teamId: apnsTeamId,
    });
  },
  onSuccess: () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'credentials', tenantId] });
    setApnsOpen(false);
    setApnsFile(null);
    setApnsKeyId('');
    setApnsTeamId('');
  },
});
```

- [ ] **Step 4: Extend platform array and update card rendering**

Replace `(['apple', 'google'] as const)` on line 181 with:

```typescript
(['apple', 'google', 'apple-apns'] as const)
```

Replace the platform label span (line 189) that uses `capitalize`:

```typescript
<span className="text-sm font-medium">{PLATFORM_LABELS[platform]}</span>
```

After the expiry display (line 195), add APNs metadata display:

```typescript
{platform === 'apple-apns' && cred?.metadata?.keyId && (
  <span className="text-xs text-muted-foreground">
    Key: {cred.metadata.keyId} / Team: {cred.metadata.teamId}
  </span>
)}
```

- [ ] **Step 5: Restructure upload dialog routing**

Replace the binary `if/else` dialog block (lines 216-287) with a three-way conditional:

```tsx
{platform === 'apple' ? (
  <Dialog open={appleOpen} onOpenChange={setAppleOpen}>
    {/* ... existing Apple dialog content unchanged ... */}
  </Dialog>
) : platform === 'google' ? (
  <Dialog open={googleOpen} onOpenChange={setGoogleOpen}>
    {/* ... existing Google dialog content unchanged ... */}
  </Dialog>
) : (
  <Dialog open={apnsOpen} onOpenChange={setApnsOpen}>
    <DialogTrigger asChild>
      <button className="text-xs text-primary hover:underline">Upload New</button>
    </DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Upload APNs Push Key</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3 py-2">
        <input
          ref={apnsInputRef}
          type="file"
          accept=".p8"
          onChange={(e) => setApnsFile(e.target.files?.[0] ?? null)}
          className="text-sm"
        />
        <input
          type="text"
          placeholder="10-character Key ID"
          value={apnsKeyId}
          onChange={(e) => setApnsKeyId(e.target.value)}
          className="rounded-md border px-3 py-2 text-sm"
        />
        <input
          type="text"
          placeholder="10-character Team ID"
          value={apnsTeamId}
          onChange={(e) => setApnsTeamId(e.target.value)}
          className="rounded-md border px-3 py-2 text-sm"
        />
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <button className="rounded-md border px-4 py-2 text-sm">Cancel</button>
        </DialogClose>
        <button
          onClick={() => uploadApnsMutation.mutate()}
          disabled={uploadApnsMutation.isPending || !apnsFile || apnsKeyId.length !== 10 || apnsTeamId.length !== 10}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {uploadApnsMutation.isPending ? 'Uploading...' : 'Upload'}
        </button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
)}
```

- [ ] **Step 6: Build frontend and verify**

Run: `cd admin && npm run build`
Expected: Build succeeds with no TypeScript errors.

- [ ] **Step 7: Commit**

```bash
git add admin/src/routes/_platform/tenants.\$tenantId.tsx
git commit -m "feat: add APNs credential card and upload dialog to platform admin"
```

---

### Task 3: Update documentation

**Files:**
- Modify: `docs/wallet-provider-setup.md:34-43`

- [ ] **Step 1: Add admin UI note to APNs section**

After the existing step 3 ("Download the `.p8` file") in the "4. APNs Push Key" section (around line 43), add:

```markdown
> **Tip:** You can upload the `.p8` key, Key ID, and Team ID through the platform admin UI
> (tenant detail → Credentials tab) as an alternative to the API. After uploading,
> activate the credential using the "Activate" button.
```

- [ ] **Step 2: Commit**

```bash
git add docs/wallet-provider-setup.md
git commit -m "docs: mention admin UI upload option for APNs credentials"
```
