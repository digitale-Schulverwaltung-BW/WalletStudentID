import { useState, useRef } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ShieldCheck, Key, Eye, Upload, ToggleLeft, ToggleRight, Copy, Check } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { getToken } from '@/lib/auth';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

const PLATFORM_DESCRIPTIONS: Record<Credential['platform'], string> = {
  apple: 'Signing certificate for Apple Wallet passes (.p12)',
  google: 'Service account for Google Wallet API (.json)',
  'apple-apns': 'Push notification key for pass updates (.p8)',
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
  if (days > 60) return { label: `Apple \u2022 ${days}d`, variant: 'green' as const };
  if (days > 30) return { label: `Apple \u2022 ${days}d`, variant: 'yellow' as const };
  return { label: `Apple \u2022 ${days}d`, variant: 'red' as const };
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

  if (isPending) return <div className="space-y-3"><div className="skeleton h-4 w-48" /><div className="skeleton h-4 w-36" /></div>;
  if (error) return <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error.message}</div>;

  const tenant = data?.tenants.find((t) => t.id === tenantId);
  if (!tenant) return <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Tenant not found.</div>;

  const badge = certBadgeProps(tenant.appleCertDaysRemaining);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Active Passes</p>
        <p className="text-3xl font-semibold tabular-nums">{tenant.activePassCount}</p>
      </div>
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Cert Health</p>
        <div className="mt-1">
          <Badge label={badge.label} variant={badge.variant} />
        </div>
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

  if (isPending) return <div className="space-y-3">{[...Array(3)].map((_, i) => <div key={i} className="skeleton h-20 w-full" />)}</div>;
  if (error) return <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error.message}</div>;

  const credentials = data?.credentials ?? [];

  return (
    <div className="space-y-3">
      {(['apple', 'google', 'apple-apns'] as const).map((platform) => {
        const cred = credentials.find((c) => c.platform === platform);
        const expiresAt = cred?.metadata?.expiresAt;
        const days = expiresAt ? daysRemaining(expiresAt) : null;

        return (
          <div key={platform} className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted shrink-0">
                  <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{PLATFORM_LABELS[platform]}</span>
                    {cred ? (
                      <Badge {...statusBadgeProps(cred.status)} />
                    ) : (
                      <Badge label="No credential" variant="neutral" />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{PLATFORM_DESCRIPTIONS[platform]}</p>
                  {platform === 'apple' && days !== null && (
                    <p className="mt-1 text-xs text-muted-foreground">{days} days remaining</p>
                  )}
                  {platform === 'apple-apns' && cred?.metadata?.keyId && (
                    <p className="mt-1 text-xs text-muted-foreground font-mono">
                      Key: {cred.metadata.keyId} / Team: {cred.metadata.teamId}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                {cred && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      toggleMutation.mutate({
                        credId: cred.id,
                        action: cred.status === 'active' ? 'deactivate' : 'activate',
                      })
                    }
                    disabled={toggleMutation.isPending}
                  >
                    {cred.status === 'active' ? (
                      <><ToggleRight className="h-3.5 w-3.5" /> Deactivate</>
                    ) : (
                      <><ToggleLeft className="h-3.5 w-3.5" /> Activate</>
                    )}
                  </Button>
                )}
                {platform === 'apple' ? (
                  <Dialog open={appleOpen} onOpenChange={setAppleOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" size="sm">
                        <Upload className="h-3.5 w-3.5" /> Upload
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Upload Apple Certificate</DialogTitle>
                      </DialogHeader>
                      <div className="grid gap-4 py-2">
                        <div className="grid gap-2">
                          <Label>Certificate File (.p12)</Label>
                          <input
                            ref={appleInputRef}
                            type="file"
                            accept=".p12"
                            onChange={(e) => setAppleFile(e.target.files?.[0] ?? null)}
                            className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary hover:file:bg-primary/20"
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Passphrase</Label>
                          <Input
                            type="password"
                            placeholder="Certificate passphrase"
                            value={applePassphrase}
                            onChange={(e) => setApplePassphrase(e.target.value)}
                          />
                        </div>
                      </div>
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button variant="outline">Cancel</Button>
                        </DialogClose>
                        <Button
                          onClick={() => uploadAppleMutation.mutate()}
                          disabled={uploadAppleMutation.isPending || !appleFile}
                        >
                          {uploadAppleMutation.isPending ? 'Uploading...' : 'Upload'}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                ) : platform === 'google' ? (
                  <Dialog open={googleOpen} onOpenChange={setGoogleOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" size="sm">
                        <Upload className="h-3.5 w-3.5" /> Upload
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Upload Google Service Account</DialogTitle>
                      </DialogHeader>
                      <div className="grid gap-4 py-2">
                        <div className="grid gap-2">
                          <Label>Service Account Key (.json)</Label>
                          <input
                            ref={googleInputRef}
                            type="file"
                            accept=".json"
                            onChange={(e) => setGoogleFile(e.target.files?.[0] ?? null)}
                            className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary hover:file:bg-primary/20"
                          />
                        </div>
                      </div>
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button variant="outline">Cancel</Button>
                        </DialogClose>
                        <Button
                          onClick={() => uploadGoogleMutation.mutate()}
                          disabled={uploadGoogleMutation.isPending || !googleFile}
                        >
                          {uploadGoogleMutation.isPending ? 'Uploading...' : 'Upload'}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                ) : (
                  <Dialog open={apnsOpen} onOpenChange={setApnsOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" size="sm">
                        <Upload className="h-3.5 w-3.5" /> Upload
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Upload APNs Push Key</DialogTitle>
                      </DialogHeader>
                      <div className="grid gap-4 py-2">
                        <div className="grid gap-2">
                          <Label>Push Key (.p8)</Label>
                          <input
                            ref={apnsInputRef}
                            type="file"
                            accept=".p8"
                            onChange={(e) => setApnsFile(e.target.files?.[0] ?? null)}
                            className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary hover:file:bg-primary/20"
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Key ID (10 characters)</Label>
                          <Input
                            placeholder="10-character Key ID"
                            value={apnsKeyId}
                            onChange={(e) => setApnsKeyId(e.target.value)}
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Team ID (10 characters)</Label>
                          <Input
                            placeholder="10-character Team ID"
                            value={apnsTeamId}
                            onChange={(e) => setApnsTeamId(e.target.value)}
                          />
                        </div>
                      </div>
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button variant="outline">Cancel</Button>
                        </DialogClose>
                        <Button
                          onClick={() => uploadApnsMutation.mutate()}
                          disabled={uploadApnsMutation.isPending || !apnsFile || apnsKeyId.length !== 10 || apnsTeamId.length !== 10}
                        >
                          {uploadApnsMutation.isPending ? 'Uploading...' : 'Upload'}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                )}
              </div>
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

  if (isPending) return <div className="space-y-3"><div className="skeleton h-9 w-32 ml-auto" /><div className="skeleton h-16 w-full" /><div className="skeleton h-16 w-full" /></div>;
  if (error) return <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error.message}</div>;

  const keys = data?.keys ?? [];

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button
          onClick={() => generateMutation.mutate()}
          disabled={generateMutation.isPending}
        >
          <Key className="h-4 w-4" />
          {generateMutation.isPending ? 'Generating...' : 'Generate Key'}
        </Button>
      </div>

      {/* Reveal modal after key generation */}
      <Dialog open={revealedKey !== null} onOpenChange={(open) => { if (!open) setRevealedKey(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New API Key Created</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Copy your key now &mdash; it won&apos;t be shown again.</p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={revealedKey ?? ''}
              className="flex-1 rounded-lg border border-border bg-muted px-3 py-2 font-mono text-sm"
            />
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                if (revealedKey) {
                  void navigator.clipboard.writeText(revealedKey).then(() => setCopied(true));
                }
              }}
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button>Done</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {keys.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-card py-12 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted mb-3">
            <Key className="h-5 w-5 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium">No API keys yet</p>
          <p className="mt-1 text-xs text-muted-foreground">Generate a key to enable API access.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60 bg-muted/40">
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Key</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Created</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key.id} className="border-b border-border/40 last:border-0 hover:bg-muted/30 transition-colors">
                  <td className="px-5 py-3.5 font-mono text-xs">{maskKey(key.keyPrefix, key.keyLast4)}</td>
                  <td className="px-5 py-3.5 text-muted-foreground">
                    {new Date(key.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {key.revokedAt ? (
                      <Badge label="Revoked" variant="neutral" />
                    ) : (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive">
                            Revoke
                          </Button>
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
        </div>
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
      {/* Breadcrumb + title */}
      <div className="mb-6">
        <Link to="/tenants" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-2">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Tenants
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{tenant?.name ?? 'Loading...'}</h1>
        {tenant && <p className="mt-0.5 text-sm text-muted-foreground">{tenant.slug}</p>}
      </div>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">
            <Eye className="h-3.5 w-3.5 mr-1.5" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="credentials">
            <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
            Credentials
          </TabsTrigger>
          <TabsTrigger value="api-keys">
            <Key className="h-3.5 w-3.5 mr-1.5" />
            API Keys
          </TabsTrigger>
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
