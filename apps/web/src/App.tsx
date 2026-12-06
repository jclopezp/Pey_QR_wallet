import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  PRODUCT_NAME,
  AuthInput,
  BankInput,
  CreateQrInput,
  ProfileInput,
  formatMxn,
  qrStatus,
  type Business,
  type Payment,
  type Qr,
  type QrPresentation,
  type RuntimeConfig,
  type SessionResponse,
  type WalletPass,
} from '@buzzqr/shared';
import { api, RequestError } from './api';
import { I18n, texts, preference, remember, useI18n, type Locale, type TextKey } from './i18n';
import { QrCode, QrPresent } from './features/qr';
import './styles/tokens.css';
import './styles/app.css';

function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<RequestError | null>(null);
  const pending = useRef(false);
  async function run(task: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(e instanceof RequestError ? e : new RequestError('internal_error'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}
function ErrorMessage({ error }: { error: RequestError | null }) {
  const { t } = useI18n();
  return error ? (
    <div className="notice error" role="alert">
      ⚠ {t(error.code)}
    </div>
  ) : null;
}
function Field({
  label,
  name,
  error,
  children,
}: {
  label: TextKey;
  name: string;
  error?: RequestError | null;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const invalid = error?.fields.includes(name);
  return (
    <label>
      {t(label)}
      {children}
      {invalid && (
        <small id={`error-${name}`} className="field-error">
          ⚠ {t('fieldError')}
        </small>
      )}
    </label>
  );
}
function fieldProps(name: string, error: RequestError | null) {
  return {
    'aria-invalid': error?.fields.includes(name) || undefined,
    'aria-describedby': error?.fields.includes(name) ? `error-${name}` : undefined,
  };
}
function validate<T>(
  schema: {
    safeParse: (
      v: unknown,
    ) =>
      { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[] }[] } };
  },
  value: unknown,
): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new RequestError(
      'validation_error',
      result.error.issues.map((i) => String(i.path[0])),
    );
  return result.data;
}
function Brand() {
  return (
    <a href="/" className="brand">
      <span className="brand-mark" aria-hidden="true">
        ▦
      </span>
      {PRODUCT_NAME}
    </a>
  );
}
function Empty({ kind }: { kind: 'qrs' | 'payments' }) {
  const { t } = useI18n();
  return (
    <div className="empty">
      <span className="empty-symbol" aria-hidden="true">
        {kind === 'qrs' ? '▦' : '↗'}
      </span>
      <h3>{t(kind === 'qrs' ? 'noQrs' : 'noPayments')}</h3>
      <p className="muted">{t(kind === 'qrs' ? 'noQrsBody' : 'noPaymentsBody')}</p>
    </div>
  );
}
function Landing() {
  const { t } = useI18n();
  return (
    <>
      <main id="main" className="landing">
        <section className="hero">
          <div>
            <p className="eyebrow">{t('heroTag')}</p>
            <h1>{t('heroTitle')}</h1>
            <p>{t('heroBody')}</p>
            <div className="actions">
              <a className="button primary" href="/signup">
                {t('start')} <span aria-hidden="true">↗</span>
              </a>
              <a className="button" href="#how">
                {t('howTitle')}
              </a>
            </div>
          </div>
          <div className="hero-card">
            <Brand />
            <QrCode value="DEMO-NOT-A-PAYMENT" label={t('demoNotice')} size={256} />
            <h3>{t('generic')}</h3>
            <small>{t('demoNotice')}</small>
          </div>
        </section>
        <section id="how">
          <p className="eyebrow">{PRODUCT_NAME}</p>
          <h2>{t('howTitle')}</h2>
          <div className="feature-grid">
            {(['step1', 'step2', 'step3'] as const).map((key, i) => (
              <article className="card" key={key}>
                <span className="step-number">0{i + 1}</span>
                <h3>{t(key)}</h3>
                <p className="muted">{t(`${key}Body`)}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="trust">
          <h2>{t('trust')}</h2>
          <p>{t('trustBody')}</p>
          <a className="button" href="/signup">
            {t('start')} ↗
          </a>
        </section>
      </main>
      <footer className="page-footer">
        {PRODUCT_NAME} · {t('footer')}
      </footer>
    </>
  );
}
function AuthForm({ signup, onAuth }: { signup: boolean; onAuth: (s: SessionResponse) => void }) {
  const { t } = useI18n();
  const action = useAction();
  return (
    <main id="main" className="auth-page">
      <section className="card">
        <p className="eyebrow">{PRODUCT_NAME}</p>
        <h1>{t(signup ? 'signupTitle' : 'loginTitle')}</h1>
        <p className="muted">{t('authBody')}</p>
        <ErrorMessage error={action.error} />
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void action.run(async () => {
              const input = validate(AuthInput, {
                email: String(data.get('email')).trim(),
                password: String(data.get('password')),
              });
              onAuth(
                await api<SessionResponse>(`/auth/${signup ? 'signup' : 'login'}`, 'POST', input),
              );
            });
          }}
        >
          <Field label="email" name="email" error={action.error}>
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              {...fieldProps('email', action.error)}
            />
          </Field>
          <Field label="password" name="password" error={action.error}>
            <input
              name="password"
              type="password"
              minLength={8}
              maxLength={128}
              autoComplete={signup ? 'new-password' : 'current-password'}
              required
              {...fieldProps('password', action.error)}
            />
            <small>{t('passwordHint')}</small>
          </Field>
          <button className="primary" disabled={action.busy}>
            {t(action.busy ? 'busy' : signup ? 'signup' : 'login')}
          </button>
        </form>
        <footer>
          {t(signup ? 'already' : 'noAccount')}{' '}
          <a href={signup ? '/login' : '/signup'}>{t(signup ? 'login' : 'signup')}</a>
        </footer>
      </section>
    </main>
  );
}
function Profile({ business, onSave }: { business: Business; onSave: (b: Business) => void }) {
  const { t } = useI18n();
  const action = useAction();
  const [name, setName] = useState(business.name ?? ''),
    [color, setColor] = useState(
      business.color ??
        getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(),
    ),
    [logo, setLogo] = useState(business.logoUrl),
    [saved, setSaved] = useState(false);
  return (
    <section className="card">
      <h2>{t('profile')}</h2>
      <ErrorMessage error={action.error} />
      {saved && <p role="status">✓ {t('saved')}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            const input = validate(ProfileInput, { name, color, logo });
            const data = await api<{ business: Business }>('/business', 'PUT', input);
            onSave(data.business);
            setSaved(true);
          });
        }}
      >
        <Field label="name" name="name" error={action.error}>
          <input
            value={name}
            maxLength={80}
            required
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            {...fieldProps('name', action.error)}
          />
        </Field>
        <label>
          {t('color')}
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
        <label>
          {t('logo')}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (
                file.size > 1048576 ||
                !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
              ) {
                action.setError(new RequestError('invalid_logo'));
                return;
              }
              const reader = new FileReader();
              reader.onload = () => setLogo(String(reader.result));
              reader.onerror = () => action.setError(new RequestError('invalid_logo'));
              reader.readAsDataURL(file);
            }}
          />
          <small>{t('logoHint')}</small>
        </label>
        {logo && (
          <button type="button" onClick={() => setLogo(null)}>
            {t('removeLogo')}
          </button>
        )}
        <div className="profile-preview" style={{ '--business-color': color } as CSSProperties}>
          <small>{t('preview')}</small>
          {logo && (
            <div>
              <img src={logo} alt="" />
            </div>
          )}
          <h3>{name || PRODUCT_NAME}</h3>
        </div>
        <button className="primary" disabled={action.busy}>
          {t(action.busy ? 'busy' : 'save')}
        </button>
      </form>
    </section>
  );
}
function Bank({
  business,
  onSave,
  config,
}: {
  business: Business;
  onSave: (b: Business) => void;
  config: RuntimeConfig;
}) {
  const { t } = useI18n();
  const action = useAction();
  return (
    <section className="card">
      <h2>{t('bank')}</h2>
      <p className="badge">◷ {t(business.bankAccountStatus)}</p>
      <ErrorMessage error={action.error} />
      {config.mode === 'mock' && (
        <div className="notice">
          <p>{t('mockBank')}</p>
          <p>{t('mockExample')}</p>
        </div>
      )}
      {business.bankAccountStatus === 'none' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void action.run(async () => {
              const input = validate(BankInput, {
                alias: data.get('alias'),
                holderName: data.get('holderName'),
                holderType: data.get('holderType'),
                clabe: data.get('clabe'),
              });
              const result = await api<{ business: Business }>('/bank-account', 'POST', input);
              onSave(result.business);
            });
          }}
        >
          {(['alias', 'holderName', 'clabe'] as const).map((name) => (
            <Field
              key={name}
              name={name}
              label={name === 'holderName' ? 'holder' : name}
              error={action.error}
            >
              <input
                name={name}
                required
                maxLength={name === 'clabe' ? 18 : 255}
                inputMode={name === 'clabe' ? 'numeric' : undefined}
                autoComplete="off"
                {...fieldProps(name, action.error)}
              />
            </Field>
          ))}
          <label>
            {t('holderType')}
            <select name="holderType">
              <option value="person">{t('person')}</option>
              <option value="company">{t('company')}</option>
            </select>
          </label>
          <button className="primary" disabled={action.busy || !business.name}>
            {t(action.busy ? 'busy' : 'registerBank')}
          </button>
        </form>
      ) : (
        <>
          <h3>{business.bankAlias}</h3>
          <p>•••• {business.clabeLast4}</p>
          <p className="muted">
            {t(
              business.bankAccountStatus === 'active'
                ? 'bankActive'
                : business.bankAccountStatus === 'rejected'
                  ? 'bankRejected'
                  : 'bankPending',
            )}
          </p>
          <button
            disabled={action.busy}
            onClick={() =>
              void action.run(async () =>
                onSave(
                  (await api<{ business: Business }>('/bank-account/refresh', 'POST', {})).business,
                ),
              )
            }
          >
            {t(action.busy ? 'busy' : 'refreshBank')}
          </button>
        </>
      )}
    </section>
  );
}
function presentation(qr: Qr): QrPresentation {
  return qr.type === 'generic'
    ? { qrString: qr.qrString, type: 'generic', amountCents: 0 }
    : {
        qrString: qr.qrString,
        type: 'custom',
        amountCents: qr.amountCents,
        concept: qr.concept ?? '',
      };
}
function QrCard({
  qr,
  business,
  config,
  reload,
  initialOpen,
}: {
  qr: Qr;
  business: Business;
  config: RuntimeConfig;
  reload: () => Promise<void>;
  initialOpen: boolean;
}) {
  const { t, locale } = useI18n();
  const action = useAction();
  const [pass, setPass] = useState<WalletPass | null>(null),
    [simulationAmount, setSimulationAmount] = useState('150.00');
  const status = qrStatus(qr);
  return (
    <article className="card qr-card">
      <div className="section-heading">
        <h3>{t(qr.type)}</h3>
        <span className="badge">
          {status === 'active' ? '◉' : '◷'} {t(status)}
        </span>
      </div>
      <p className="muted">{qr.concept || t('genericHelp')}</p>
      {qr.type === 'custom' && (
        <p className="qr-amount-small">{formatMxn(qr.amountCents, locale)}</p>
      )}
      <QrCode
        value={qr.qrString}
        label={`${business.name} · ${t(qr.type)}`}
        locale={locale}
        size={256}
      />
      <small>
        {t('created')}: {new Date(qr.createdAt).toLocaleString(locale)}
        {qr.expiresAt && (
          <>
            <br />
            {t('expires')}: {new Date(qr.expiresAt).toLocaleString(locale)}
          </>
        )}
      </small>
      {status !== 'active' && <p className="notice">⚠ {t('warningQr')}</p>}
      <ErrorMessage error={action.error} />
      <div className="actions">
        <QrPresent
          qr={presentation(qr)}
          businessName={business.name ?? PRODUCT_NAME}
          logoUrl={business.logoUrl ?? undefined}
          locale={locale}
          initialOpen={initialOpen}
          notice={[
            config.mode === 'mock' ? t('demoNotice') : '',
            status !== 'active' ? t('warningQr') : '',
            qr.expiresAt ? `${t('expires')}: ${new Date(qr.expiresAt).toLocaleString(locale)}` : '',
          ]
            .filter(Boolean)
            .join(' ')}
        />
        {qr.active && (
          <button
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                await api(`/qrs/${qr.id}`, 'PATCH', { active: false });
                await reload();
              })
            }
          >
            {t('deactivate')}
          </button>
        )}
      </div>
      <div className="actions">
        {(['apple', 'google'] as const).map((platform) => (
          <button
            key={platform}
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                setPass(await api<WalletPass>(`/qrs/${qr.id}/wallet`, 'POST', { platform }));
                await reload();
              })
            }
          >
            {t(platform)} {qr.walletStatus === platform ? '✓' : ''}
          </button>
        ))}
      </div>
      {pass && (
        <section className="card wallet-preview" aria-label={t('wallet')}>
          <p role="status">✓ {t('walletAdded')}</p>
          <h3>{pass.businessName}</h3>
          <p>{t('walletMock')}</p>
          <QrCode value={pass.qr.qrString} label={t('walletMock')} size={240} />
          <button onClick={() => setPass(null)}>{t('close')}</button>
        </section>
      )}
      {config.devTools && (
        <form
          style={{ marginTop: 'var(--space-3)' }}
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(async () => {
              await api('/dev/simulate-payment', 'POST', {
                qrId: qr.id,
                ...(qr.type === 'generic' ? { amount: simulationAmount } : {}),
              });
              await reload();
            });
          }}
        >
          {qr.type === 'generic' && (
            <label>
              {t('amount')}
              <input
                value={simulationAmount}
                onChange={(e) => setSimulationAmount(e.target.value)}
                inputMode="decimal"
                required
              />
            </label>
          )}
          <button disabled={action.busy}>{t(action.busy ? 'busy' : 'simulate')}</button>
          <small>{t('demoNotice')}</small>
        </form>
      )}
    </article>
  );
}
function CreateForms({
  business,
  onCreated,
}: {
  business: Business;
  onCreated: (qr: Qr) => Promise<void>;
}) {
  const { t } = useI18n();
  const action = useAction();
  const key = useRef<string | null>(null);
  const previousBody = useRef('');
  const ready = !!business.name && business.bankAccountStatus === 'active';
  async function create(value: unknown) {
    const body = validate(CreateQrInput, value);
    const fingerprint = JSON.stringify(body);
    if (fingerprint !== previousBody.current) key.current = null;
    previousBody.current = fingerprint;
    key.current ??= crypto.randomUUID();
    const result = await api<{ qr: Qr }>('/qrs', 'POST', body, key.current);
    key.current = null;
    await onCreated(result.qr);
  }
  return (
    <>
      <ErrorMessage error={action.error} />
      {!ready && (
        <div className="notice">
          ◷ {t('bankRequired')} <a href="/app/settings">{t('settings')}</a>
        </div>
      )}
      <div className="create-grid">
        <section className="card">
          <h2>{t('generic')}</h2>
          <p className="muted">{t('genericHelp')}</p>
          <button
            className="primary"
            disabled={!ready || action.busy}
            onClick={() => void action.run(() => create({ type: 'generic' }))}
          >
            {t(action.busy ? 'busy' : 'createGeneric')}
          </button>
        </section>
        <section className="card">
          <h2>{t('custom')}</h2>
          <p className="muted">{t('customHelp')}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const data = new FormData(form);
              void action.run(async () => {
                await create({
                  type: 'custom',
                  amount: String(data.get('amount')),
                  concept: String(data.get('concept')),
                  ...(data.get('expiration') ? { expiration: Number(data.get('expiration')) } : {}),
                });
                form.reset();
              });
            }}
          >
            <Field label="amount" name="amount" error={action.error}>
              <input
                name="amount"
                inputMode="decimal"
                required
                {...fieldProps('amount', action.error)}
              />
            </Field>
            <Field label="concept" name="concept" error={action.error}>
              <input
                name="concept"
                required
                maxLength={40}
                {...fieldProps('concept', action.error)}
              />
            </Field>
            <Field label="expiration" name="expiration" error={action.error}>
              <input
                name="expiration"
                type="number"
                min={360}
                max={31536000}
                step={1}
                {...fieldProps('expiration', action.error)}
              />
              <small>{t('expirationHelp')}</small>
            </Field>
            <button className="primary" disabled={!ready || action.busy}>
              {t(action.busy ? 'busy' : 'createCustom')}
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
function PaymentTable({ payments }: { payments: Payment[] }) {
  const { t, locale } = useI18n();
  if (!payments.length) return <Empty kind="payments" />;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>{t('payment')}</th>
            <th>{t('date')}</th>
            <th>{t('amount')}</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.id}>
              <td>
                <strong>{p.concept || t('generic')}</strong>
                {p.simulated && (
                  <>
                    {' '}
                    <span className="badge">{t('simulation')}</span>
                  </>
                )}
              </td>
              <td>{new Date(p.datePaid).toLocaleString(locale)}</td>
              <td className="money">{formatMxn(p.amountCents, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function History({ qrs, payments }: { qrs: Qr[]; payments: Payment[] }) {
  const { t, locale } = useI18n();
  const [filters, setFilters] = useState({ qrId: '', from: '', to: '' });
  const visible = payments.filter(
    (p) =>
      (!filters.qrId || p.qrId === filters.qrId) &&
      (!filters.from || p.datePaid >= new Date(`${filters.from}T00:00:00`).getTime()) &&
      (!filters.to || p.datePaid <= new Date(`${filters.to}T23:59:59.999`).getTime()),
  );
  return (
    <>
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setFilters({
            qrId: String(form.get('qrId') || ''),
            from: String(form.get('from') || ''),
            to: String(form.get('to') || ''),
          });
        }}
      >
        <label>
          {t('filterQr')}
          <select name="qrId">
            <option value="">{t('allQrs')}</option>
            {qrs.map((q) => (
              <option key={q.id} value={q.id}>
                {q.concept || t(q.type)} · {new Date(q.createdAt).toLocaleString(locale)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('from')}
          <input type="date" name="from" />
        </label>
        <label>
          {t('to')}
          <input type="date" name="to" />
        </label>
        <button>{t('filter')}</button>
      </form>
      <section className="card">
        <div className="section-heading">
          <h2>{t('filteredTotal')}</h2>
          <strong className="money">
            {formatMxn(
              visible.reduce((sum, p) => sum + p.amountCents, 0),
              locale,
            )}
          </strong>
        </div>
        <PaymentTable payments={visible} />
      </section>
    </>
  );
}
function Dashboard({
  session,
  setSession,
  config,
  path,
}: {
  session: SessionResponse;
  setSession: (s: SessionResponse) => void;
  config: RuntimeConfig;
  path: string;
}) {
  const { t, locale } = useI18n();
  const [qrs, setQrs] = useState<Qr[]>([]),
    [payments, setPayments] = useState<Payment[]>([]),
    [dataError, setDataError] = useState<RequestError | null>(null),
    [created, setCreated] = useState<string | null>(null),
    [creationVersion, setCreationVersion] = useState(0),
    [showInactive, setShowInactive] = useState(false),
    [toast, setToast] = useState<Payment | null>(null),
    [connection, setConnection] = useState<TextKey>('connection'),
    [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const reload = useCallback(async () => {
    try {
      const [qrData, paymentData] = await Promise.all([
        api<{ qrs: Qr[] }>('/qrs'),
        api<{ payments: Payment[] }>('/payments'),
      ]);
      setQrs(qrData.qrs);
      setPayments(paymentData.payments);
      setDataError(null);
    } catch (e) {
      setDataError(e instanceof RequestError ? e : new RequestError('network_error'));
    }
  }, []);
  useEffect(() => {
    void reload();
    const stream = new EventSource('/api/events');
    stream.onopen = () => {
      setConnection('connected');
      void reload();
    };
    stream.onerror = () => setConnection('disconnected');
    stream.addEventListener('payment.received', (event) => {
      const payment = JSON.parse((event as MessageEvent<string>).data) as Payment;
      setToast(payment);
      void reload();
      if (soundRef.current && audio.current) {
        const context = audio.current;
        const osc = context.createOscillator(),
          gain = context.createGain();
        osc.connect(gain);
        gain.connect(context.destination);
        osc.frequency.value = 660;
        gain.gain.setValueAtTime(0.08, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.25);
        osc.start();
        osc.stop(context.currentTime + 0.25);
      }
    });
    stream.addEventListener('bank.updated', () => {
      void api<SessionResponse>('/auth/me')
        .then(setSession)
        .catch(() => {});
    });
    return () => stream.close();
  }, [reload]);
  const business = session.business;
  const settings = path === '/app/settings' || !business.name;
  const isHistory = path === '/app/history';
  const isQrs = path === '/app/qrs';
  const page: TextKey = settings ? 'settings' : isHistory ? 'history' : isQrs ? 'qrs' : 'dashboard';
  const save = (b: Business) => setSession({ ...session, business: b });
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  const today = payments
      .filter((p) => p.datePaid >= date.getTime())
      .reduce((sum, p) => sum + p.amountCents, 0),
    total = payments.reduce((sum, p) => sum + p.amountCents, 0);
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="workspace-name">
          <strong>{business.name || PRODUCT_NAME}</strong>
          <br />
          <small>{session.user.email}</small>
        </div>
        <nav aria-label={t('dashboard')}>
          {(
            [
              ['/app', 'dashboard', '◫'],
              ['/app/qrs', 'qrs', '▦'],
              ['/app/history', 'history', '↗'],
              ['/app/settings', 'settings', '⚙'],
            ] as const
          ).map(([href, key, icon]) => (
            <a href={href} key={href} aria-current={page === key ? 'page' : undefined}>
              <span aria-hidden="true">{icon} </span>
              {t(key)}
            </a>
          ))}
        </nav>
      </aside>
      <main id="main" className="workspace">
        <header className="page-heading">
          <div>
            <p className="eyebrow">{business.name || PRODUCT_NAME}</p>
            <h1>
              {t(settings ? 'setupTitle' : isHistory ? 'history' : isQrs ? 'qrs' : 'welcome')}
            </h1>
            <p className="muted">{t(settings ? 'setupBody' : 'overviewBody')}</p>
          </div>
          <div>
            <span className="badge">{t(config.mode === 'mock' ? 'demo' : 'live')}</span>
            <p className="connection">● {t(connection)}</p>
            <span className="badge">
              ◷ {t('bank')}: {t(business.bankAccountStatus)}
            </span>
          </div>
        </header>
        {config.mode === 'mock' && <div className="notice">ⓘ {t('demoNotice')}</div>}
        <ErrorMessage error={dataError} />
        {dataError && <button onClick={() => void reload()}>{t('retry')}</button>}
        {settings ? (
          <div className="settings-grid">
            <Profile business={business} onSave={save} />
            <Bank business={business} onSave={save} config={config} />
          </div>
        ) : isHistory ? (
          <History qrs={qrs} payments={payments} />
        ) : isQrs ? (
          <>
            <CreateForms
              business={business}
              onCreated={async (qr) => {
                setCreated(qr.id);
                setCreationVersion((v) => v + 1);
                await reload();
              }}
            />
            <div className="section-heading">
              <h2>{t('qrs')}</h2>
              <label className="check">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                />
                {t('showInactive')}
              </label>
            </div>
            {qrs.filter((q) => showInactive || q.active).length ? (
              <div className="qr-grid">
                {qrs
                  .filter((q) => showInactive || q.active)
                  .map((q) => (
                    <QrCard
                      key={`${q.id}-${created === q.id ? creationVersion : 0}`}
                      qr={q}
                      business={business}
                      config={config}
                      reload={reload}
                      initialOpen={created === q.id}
                    />
                  ))}
              </div>
            ) : (
              <section className="card">
                <Empty kind="qrs" />
              </section>
            )}
          </>
        ) : (
          <>
            {business.bankAccountStatus !== 'active' && (
              <div className="notice">
                ◷ {t('bankRequired')} <a href="/app/settings">{t('settings')} ↗</a>
              </div>
            )}
            <section className="stats">
              {(
                [
                  ['today', formatMxn(today, locale)],
                  ['total', formatMxn(total, locale)],
                  ['paymentsCount', String(payments.length)],
                ] as const
              ).map(([key, value]) => (
                <article key={key} className="card">
                  <small>{t(key)}</small>
                  <p className="stat-value">{value}</p>
                </article>
              ))}
            </section>
            <section className="card">
              <div className="section-heading">
                <h2>{t('recent')}</h2>
                <div className="actions">
                  <a className="button primary" href="/app/qrs">
                    + {t('newQr')}
                  </a>
                  <a href="/app/history">{t('allPayments')}</a>
                </div>
              </div>
              <PaymentTable payments={payments.slice(0, 5)} />
            </section>
          </>
        )}
        <footer className="page-footer">
          <label className="check">
            <input
              type="checkbox"
              checked={sound}
              onChange={(e) => {
                setSound(e.target.checked);
                if (e.target.checked) {
                  audio.current ??= new AudioContext();
                  void audio.current.resume().catch(() => {});
                }
              }}
            />
            {t('sound')} · {t(sound ? 'soundOn' : 'soundOff')}
          </label>
        </footer>
      </main>
      {toast && (
        <aside className="toast" role="status" aria-live="polite">
          <span aria-hidden="true">✓</span>
          <div>
            <strong>{t('received')}</strong>
            <p>
              {formatMxn(toast.amountCents, locale)} {toast.simulated ? `· ${t('simulation')}` : ''}
            </p>
            <small>{toast.concept}</small>
          </div>
          <button onClick={() => setToast(null)} aria-label={t('close')}>
            ×
          </button>
        </aside>
      )}
    </div>
  );
}
export function App() {
  const [locale, setLocale] = useState<Locale>(() =>
    preference('buzzqr-language', 'es-MX') === 'en' ? 'en' : 'es-MX',
  );
  const [theme, setTheme] = useState(() => preference('buzzqr-theme', 'system'));
  const [session, setSession] = useState<SessionResponse | null>(null),
    [config, setConfig] = useState<RuntimeConfig>({ mode: 'mock', devTools: false }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<RequestError | null>(null);
  const [path, setPath] = useState(location.pathname);
  const t = (key: TextKey) =>
    texts[locale][key] ?? texts['es-MX'][key] ?? texts[locale].internal_error;
  const navigate = (to: string) => {
    history.pushState({}, '', to);
    setPath(to);
  };
  useEffect(() => {
    const pop = () => setPath(location.pathname);
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = PRODUCT_NAME;
    remember('buzzqr-language', locale);
  }, [locale]);
  useEffect(() => {
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
    remember('buzzqr-theme', theme);
  }, [theme]);
  useEffect(() => {
    let active = true;
    api<SessionResponse>('/auth/me')
      .then(async (result) => {
        const settings = await api<RuntimeConfig>('/config');
        if (active) {
          setSession(result);
          setConfig(settings);
        }
      })
      .catch((e) => {
        if (active && e instanceof RequestError && e.code !== 'unauthenticated') setError(e);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!loading && !session && path.startsWith('/app') && !error) navigate('/login');
  }, [loading, session, path, error]);
  async function onAuth(result: SessionResponse) {
    setSession(result);
    try {
      setConfig(await api('/config'));
      navigate(result.business.name ? '/app' : '/app/settings');
    } catch (e) {
      setError(e as RequestError);
    }
  }
  return (
    <I18n.Provider value={{ locale, t }}>
      <a className="skip" href="#main">
        {t('skip')}
      </a>
      <header className="topbar">
        <Brand />
        <div className="tools">
          <label>
            {t('language')}
            <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
              <option value="es-MX">{t('spanish')}</option>
              <option value="en">{t('english')}</option>
            </select>
          </label>
          <label>
            {t('theme')}
            <select value={theme} onChange={(e) => setTheme(e.target.value)}>
              {(['system', 'light', 'dark'] as const).map((value) => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          </label>
          {session ? (
            <>
              <a href="/app" className="button">
                {t('dashboard')}
              </a>
              <button
                onClick={() => {
                  void api('/auth/logout', 'POST', {})
                    .then(() => {
                      setSession(null);
                      navigate('/login');
                    })
                    .catch((e) => setError(e));
                }}
              >
                {t('logout')}
              </button>
            </>
          ) : (
            <a href="/login" className="button">
              {t('login')}
            </a>
          )}
        </div>
      </header>
      {error && (
        <div className="error-page">
          <ErrorMessage error={error} />
          <button onClick={() => location.reload()}>{t('retry')}</button>
        </div>
      )}
      {path === '/' ? (
        <Landing />
      ) : loading ? (
        <main id="main" className="error-page" role="status">
          {t('loading')}
        </main>
      ) : path === '/signup' || path === '/login' ? (
        <AuthForm signup={path === '/signup'} onAuth={(s) => void onAuth(s)} />
      ) : session ? (
        <Dashboard session={session} setSession={setSession} config={config} path={path} />
      ) : null}
    </I18n.Provider>
  );
}
