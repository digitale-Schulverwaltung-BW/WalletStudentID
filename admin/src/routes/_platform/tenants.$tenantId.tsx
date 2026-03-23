import { useState, useRef } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { getToken } from '@/lib/auth';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/dialog';

// --- Types ---

interface Tenant {
  id: string;
  name: string;
  slug: string;
  activePassCount: number;
  appleCertDaysRemaining: number | null;
}

interface Credential {
  id: string;
  platform: 'apple' | 'google' | 'apple-apns';
  status: 'active' | 'pending' | 'previous';
  metadata: { expiresAt?: string; keyId?: string; teamId?: string } | null;
}

const PLATFORM_LABELS: Record<Credential['platform'], string> = {
  apple: 'Apple',
  google: 'Google',
  'apple-apns': 'Apple APNs',
};

interface ApiKey {
  id: string;
  keyPrefix: string;
  keyLast4: string;
  createdAt: string;
  revokedAt: string | null;
}

// --- Helpers ---

function certBadgeProps(days: number | null) {
  if (days === null) return { label: 'No cert', variant: 'neutral' as const };
  if (days > 60) return { label: `Apple • ${days}d`, variant: 'green' as const };
  if (days > 30) return { label: `Apple • ${days}d`, variant: 'yellow' as const };
  return { label: `Apple • ${days}d`, variant: 'red' as const };
}

function statusBadgeProps(status: Credential['status']) {
  if (status === 'active') return { label: 'Active', variant: 'green' as const };
  if (status === 'pending') return { label: 'Pending', variant: 'yellow' as const };
  return { label: 'Inactive', variant: 'neutral' as const };
}

function daysRemaining(expiresAt: string): number {
  return Math.floor((new Date(expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

function maskKey(keyPrefix: string, keyLast4: string): string {
  return `${keyPrefix}***${keyLast4}`;
}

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

// --- Overview Tab ---

function OverviewTab({ tenantId }: { tenantId: string }) {
  const { data, isPending, error } = useQuery({
    queryKey: ['admin', 'tenants'],
    queryFn: () => apiFetch<{ tenants: Tenant[] }>('/admin/api/tenants'),
  });

  if (isPending) return <div className="text-sm text-muted-foreground">Loading...</div>;
  if (error) return <div className="text-sm text-red-600">{error.message}</div>;

  const tenant = data?.tenants.find((t) => t.id === tenantId);
  if (!tenant) return <div className="text-sm text-red-600">Tenant not found.</div>;

  const badge = certBadgeProps(tenant.appleCertDaysRemaining);

  return (
    <div className="space-y-4">
      <div className="text-sm text-muted-foreground">
        Active Passes: <span className="font-medium text-foreground">{tenant.activePassCount}</span>
      </div>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        Cert Health: <Badge label={badge.label} variant={badge.variant} />
      </div>
    </div>
  );
}

// --- Credentials Tab ---

function CredentialsTab({ tenantId }: { tenantId: string }) {
  const queryClient = useQueryClient();
  const [appleFile, setAppleFile] = useState<File | null>(null);
  const [applePassphrase, setApplePassphrase] = useState('');
  const [appleOpen, setAppleOpen] = useState(false);
  const [googleFile, setGoogleFile] = useState<File | null>(null);
  const [googleOpen, setGoogleOpen] = useState(false);
  const appleInputRef = useRef<HTMLInputElement>(null);
  const googleInputRef = useRef<HTMLInputElement>(null);

  const { data, isPending, error } = useQuery({
    queryKey: ['admin', 'credentials', tenantId],
    queryFn: () => apiFetch<{ credentials: Credential[] }>(`/admin/api/tenants/${tenantId}/credentials`),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ credId, action }: { credId: string; action: 'activate' | 'deactivate' }) =>
      apiFetch(`/admin/api/tenants/${tenantId}/credentials/${credId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin', 'credentials', tenantId] }),
  });

  const uploadAppleMutation = useMutation({
    mutationFn: () => {
      if (!appleFile) throw new Error('No file selected');
      return uploadCredential(tenantId, 'apple', appleFile, applePassphrase);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'credentials', tenantId] });
      setAppleOpen(false);
      setAppleFile(null);
      setApplePassphrase('');
    },
  });

  const uploadGoogleMutation = useMutation({
    mutationFn: () => {
      if (!googleFile) throw new Error('No file selected');
      return uploadCredential(tenantId, 'google', googleFile);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'credentials', tenantId] });
      setGoogleOpen(false);
      setGoogleFile(null);
    },
  });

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

  if (isPending) return <div className="text-sm text-muted-foreground">Loading...</div>;
  if (error) return <div className="text-sm text-red-600">{error.message}</div>;

  const credentials = data?.credentials ?? [];

  return (
    <div className="space-y-3">
      {(['apple', 'google', 'apple-apns'] as const).map((platform) => {
        const cred = credentials.find((c) => c.platform === platform);
        const expiresAt = cred?.metadata?.expiresAt;
        const days = expiresAt ? daysRemaining(expiresAt) : null;

        return (
          <div key={platform} className="flex items-center justify-between rounded-md border px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium">{PLATFORM_LABELS[platform]}</span>
              {cred ? (
                <>
                  <Badge {...statusBadgeProps(cred.status)} />
                  {platform === 'apple' && days !== null && (
                    <span className="text-xs text-muted-foreground">{days}d remaining</span>
                  )}
                  {platform === 'apple-apns' && cred?.metadata?.keyId && (
                    <span className="text-xs text-muted-foreground">
                      Key: {cred.metadata.keyId} / Team: {cred.metadata.teamId}
                    </span>
                  )}
                </>
              ) : (
                <Badge label="No credential" variant="neutral" />
              )}
            </div>
            <div className="flex gap-2">
              {cred && (
                <button
                  onClick={() =>
                    toggleMutation.mutate({
                      credId: cred.id,
                      action: cred.status === 'active' ? 'deactivate' : 'activate',
                    })
                  }
                  disabled={toggleMutation.isPending}
                  className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  {cred.status === 'active' ? 'Deactivate' : 'Activate'}
                </button>
              )}
              {platform === 'apple' ? (
                <Dialog open={appleOpen} onOpenChange={setAppleOpen}>
                  <DialogTrigger asChild>
                    <button className="text-xs text-primary hover:underline">Upload New</button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Upload Apple Certificate</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-3 py-2">
                      <input
                        ref={appleInputRef}
                        type="file"
                        accept=".p12"
                        onChange={(e) => setAppleFile(e.target.files?.[0] ?? null)}
                        className="text-sm"
                      />
                      <input
                        type="password"
                        placeholder="Passphrase"
                        value={applePassphrase}
                        onChange={(e) => setApplePassphrase(e.target.value)}
                        className="rounded-md border px-3 py-2 text-sm"
                      />
                    </div>
                    <DialogFooter>
                      <DialogClose asChild>
                        <button className="rounded-md border px-4 py-2 text-sm">Cancel</button>
                      </DialogClose>
                      <button
                        onClick={() => uploadAppleMutation.mutate()}
                        disabled={uploadAppleMutation.isPending || !appleFile}
                        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                      >
                        {uploadAppleMutation.isPending ? 'Uploading...' : 'Upload'}
                      </button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              ) : platform === 'google' ? (
                <Dialog open={googleOpen} onOpenChange={setGoogleOpen}>
                  <DialogTrigger asChild>
                    <button className="text-xs text-primary hover:underline">Upload New</button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Upload Google Service Account</DialogTitle>
                    </DialogHeader>
                    <div className="py-2">
                      <input
                        ref={googleInputRef}
                        type="file"
                        accept=".json"
                        onChange={(e) => setGoogleFile(e.target.files?.[0] ?? null)}
                        className="text-sm"
                      />
                    </div>
                    <DialogFooter>
                      <DialogClose asChild>
                        <button className="rounded-md border px-4 py-2 text-sm">Cancel</button>
                      </DialogClose>
                      <button
                        onClick={() => uploadGoogleMutation.mutate()}
                        disabled={uploadGoogleMutation.isPending || !googleFile}
                        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                      >
                        {uploadGoogleMutation.isPending ? 'Uploading...' : 'Upload'}
                      </button>
                    </DialogFooter>
                  </DialogContent>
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
            </div>
          </div>
        );
      })}
    </div>
  );
}

// --- API Keys Tab ---

function ApiKeysTab({ tenantId }: { tenantId: string }) {
  const queryClient = useQueryClient();
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data, isPending, error } = useQuery({
    queryKey: ['admin', 'api-keys', tenantId],
    queryFn: () => apiFetch<{ keys: ApiKey[] }>(`/admin/api/tenants/${tenantId}/api-keys`),
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ key: { id: string; rawKey: string; keyPrefix: string; keyLast4: string } }>(
        `/admin/api/tenants/${tenantId}/api-keys`,
        { method: 'POST' },
      ),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'api-keys', tenantId] });
      setRevealedKey(result.key.rawKey);
      setCopied(false);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (keyId: string) =>
      apiFetch(`/admin/api/tenants/${tenantId}/api-keys/${keyId}`, { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin', 'api-keys', tenantId] }),
  });

  if (isPending) return <div className="text-sm text-muted-foreground">Loading...</div>;
  if (error) return <div className="text-sm text-red-600">{error.message}</div>;

  const keys = data?.keys ?? [];

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <button
          onClick={() => generateMutation.mutate()}
          disabled={generateMutation.isPending}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {generateMutation.isPending ? 'Generating...' : 'Generate Key'}
        </button>
      </div>

      {/* Reveal modal after key generation */}
      <Dialog open={revealedKey !== null} onOpenChange={(open) => { if (!open) setRevealedKey(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New API Key Created</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Copy your key now — it won&apos;t be shown again.</p>
          <input
            readOnly
            value={revealedKey ?? ''}
            className="w-full rounded-md border bg-muted px-3 py-2 font-mono text-sm"
          />
          <DialogFooter>
            <button
              onClick={() => {
                if (revealedKey) {
                  void navigator.clipboard.writeText(revealedKey).then(() => setCopied(true));
                }
              }}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <DialogClose asChild>
              <button className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                Done
              </button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {keys.length === 0 ? (
        <p className="text-sm text-muted-foreground">No API keys yet.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="pb-2 pr-4 font-medium">Key</th>
              <th className="pb-2 pr-4 font-medium">Created</th>
              <th className="pb-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key.id} className="border-b last:border-0">
                <td className="py-3 pr-4 font-mono">{maskKey(key.keyPrefix, key.keyLast4)}</td>
                <td className="py-3 pr-4 text-muted-foreground">
                  {new Date(key.createdAt).toLocaleDateString()}
                </td>
                <td className="py-3">
                  {key.revokedAt ? (
                    <Badge label="Revoked" variant="neutral" />
                  ) : (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <button className="text-xs text-red-600 hover:text-red-700">Revoke</button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Revoke this key?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Revoking <span className="font-mono">{maskKey(key.keyPrefix, key.keyLast4)}</span> will immediately invalidate it. This cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => revokeMutation.mutate(key.id)}
                            disabled={revokeMutation.isPending}
                          >
                            {revokeMutation.isPending ? 'Revoking...' : 'Revoke'}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// --- Main Page ---

function TenantDetailPage() {
  const { tenantId } = Route.useParams();
  const { data } = useQuery({
    queryKey: ['admin', 'tenants'],
    queryFn: () => apiFetch<{ tenants: Tenant[] }>('/admin/api/tenants'),
  });
  const tenant = data?.tenants.find((t) => t.id === tenantId);

  return (
    <div>
      <div className="mb-6 flex items-center gap-3">
        <Link to="/tenants" className="text-sm text-muted-foreground hover:text-foreground">
          ← Tenants
        </Link>
        <h1 className="text-xl font-semibold">{tenant?.name ?? tenantId}</h1>
      </div>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="credentials">Credentials</TabsTrigger>
          <TabsTrigger value="api-keys">API Keys</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="pt-4">
          <OverviewTab tenantId={tenantId} />
        </TabsContent>

        <TabsContent value="credentials" className="pt-4">
          <CredentialsTab tenantId={tenantId} />
        </TabsContent>

        <TabsContent value="api-keys" className="pt-4">
          <ApiKeysTab tenantId={tenantId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export const Route = createFileRoute('/_platform/tenants/$tenantId')({
  component: TenantDetailPage,
});
