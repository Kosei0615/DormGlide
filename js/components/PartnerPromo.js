// Partner promo banner (Browse page, both modes) + "leaving DormGlide" popup.
// First partner: Harvest Pizzeria Granville, 5% off online orders on Toast with
// a promo code. To end or change the deal, edit PARTNER_PROMO below (set
// endsAt to an ISO date to hide the banner automatically from that day on).
(() => {
    const PARTNER_PROMO = {
        id: 'harvest-granville-2026',
        partner: 'Harvest Pizzeria Granville',
        headline: '5% off Harvest Pizza',
        code: 'DormGlyde',
        // Harvest's own "Order Online" button sends people here (Toast).
        url: 'https://order.toasttab.com/online/harvest-pizzeria-granville-454-s-main-st',
        host: 'order.toasttab.com',
        // Last day is Dec 11 (Granville time); hidden from midnight Dec 12.
        endsAt: '2026-12-12T00:00:00-05:00',
        endsLabel: 'Dec 11',
        campusEmailDomain: 'denison.edu'
    };

    const DISMISS_KEY = `dormglide_promo_dismissed_${PARTNER_PROMO.id}`;

    // Funnel tracking (migration 31). Fire-and-forget: a failed log never
    // affects the banner. The database keeps one row per student per step per
    // day; the session guard below just avoids repeat network calls.
    const logged = new Set();
    const track = (event) => {
        const key = `${event}:${new Date().toDateString()}`;
        if (logged.has(key)) return;
        logged.add(key);
        try {
            const client = window.SupabaseClient;
            if (!client?.rpc) return;
            client.rpc('log_promo_event', { p_promo_id: PARTNER_PROMO.id, p_event: event })
                .then(({ error }) => { if (error) console.warn('[DormGlide] promo log failed:', error.message); })
                .catch(() => {});
        } catch (_e) { /* never block the UI */ }
    };

    const isActive = () => !PARTNER_PROMO.endsAt || Date.now() < new Date(PARTNER_PROMO.endsAt).getTime();

    // Granville restaurant, so only Denison accounts see it.
    const isEligible = (user) => {
        const email = String(user?.email || '').toLowerCase();
        return Boolean(user?.id) && email.endsWith(`@${PARTNER_PROMO.campusEmailDomain}`);
    };

    const readDismissed = () => {
        try { return window.sessionStorage.getItem(DISMISS_KEY) === '1'; } catch (_e) { return false; }
    };
    const writeDismissed = () => {
        try { window.sessionStorage.setItem(DISMISS_KEY, '1'); } catch (_e) { /* private mode */ }
    };

    // Clipboard API first, then the old textarea trick (older iOS Safari).
    const copyText = (text) => {
        try {
            if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(text).catch(() => {});
                return true;
            }
        } catch (_e) { /* fall through */ }
        try {
            const area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(area);
            return ok;
        } catch (_e) {
            return false;
        }
    };

    const PartnerPromoModal = ({ onClose }) => {
        const [copied, setCopied] = React.useState(false);
        const continueRef = React.useRef(null);

        React.useEffect(() => {
            const onKey = (event) => { if (event.key === 'Escape') onClose(); };
            document.addEventListener('keydown', onKey);
            continueRef.current?.focus();
            return () => document.removeEventListener('keydown', onKey);
        }, [onClose]);

        const copy = () => {
            track('copy');
            if (copyText(PARTNER_PROMO.code)) {
                setCopied(true);
                window.DormGlideToast?.success?.('Code copied.');
            }
        };

        // A real link (not window.open) so phone browsers never block the new tab.
        const onContinue = () => {
            track('continue');
            copyText(PARTNER_PROMO.code);
            window.setTimeout(onClose, 300);
        };

        return React.createElement('div', {
            className: 'partner-promo-overlay',
            onClick: (event) => { if (event.target === event.currentTarget) onClose(); }
        },
            React.createElement('div', {
                className: 'partner-promo-modal',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-labelledby': 'partner-promo-title'
            },
                React.createElement('button', { className: 'partner-promo-x', onClick: onClose, 'aria-label': 'Close' }, '×'),
                React.createElement('div', { className: 'partner-promo-modal-icon', 'aria-hidden': true }, '🍕'),
                React.createElement('h2', { id: 'partner-promo-title' }, `You're about to go to ${PARTNER_PROMO.partner}`),
                React.createElement('p', { className: 'partner-promo-lead' },
                    `Order online and enter this code at checkout for 5% off. Type it exactly as shown. Ends ${PARTNER_PROMO.endsLabel}.`),
                React.createElement('div', { className: 'partner-promo-code-row' },
                    React.createElement('span', { className: 'partner-promo-code', 'aria-label': `Code ${PARTNER_PROMO.code}` }, PARTNER_PROMO.code),
                    React.createElement('button', { className: 'partner-promo-copy', onClick: copy }, copied ? '✓ Copied' : 'Copy code')
                ),
                React.createElement('a', {
                    ref: continueRef,
                    className: 'partner-promo-continue',
                    href: PARTNER_PROMO.url,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    onClick: onContinue
                }, 'Continue to Harvest →'),
                React.createElement('p', { className: 'partner-promo-fine' },
                    `We copy the code for you, then open ${PARTNER_PROMO.host} in a new tab. Harvest handles your order and payment; DormGlide never sees it.`)
            )
        );
    };

    const PartnerPromoBanner = ({ currentUser }) => {
        const [dismissed, setDismissed] = React.useState(readDismissed);
        const [open, setOpen] = React.useState(false);
        const close = React.useCallback(() => setOpen(false), []);
        const visible = isActive() && isEligible(currentUser) && !dismissed;

        React.useEffect(() => { if (visible) track('view'); }, [visible]);

        if (!visible) return null;

        return React.createElement(React.Fragment, null,
            React.createElement('div', { className: 'partner-promo' },
                React.createElement('button', {
                    className: 'partner-promo-main',
                    onClick: () => { track('open'); setOpen(true); },
                    'aria-haspopup': 'dialog'
                },
                    React.createElement('span', { className: 'partner-promo-icon', 'aria-hidden': true }, '🍕'),
                    React.createElement('span', { className: 'partner-promo-text' },
                        React.createElement('span', { className: 'partner-promo-tag' }, 'Partner deal'),
                        React.createElement('strong', null, PARTNER_PROMO.headline),
                        React.createElement('span', { className: 'partner-promo-sub' }, `Granville · online orders · ends ${PARTNER_PROMO.endsLabel}`),
                        React.createElement('span', { className: 'partner-promo-cta-inline' }, 'Click for code →')
                    ),
                    React.createElement('span', { className: 'partner-promo-cta' }, 'Click for code')
                ),
                React.createElement('button', {
                    className: 'partner-promo-dismiss',
                    onClick: () => { writeDismissed(); setDismissed(true); },
                    'aria-label': 'Hide this deal'
                }, '×')
            ),
            open && React.createElement(PartnerPromoModal, { onClose: close })
        );
    };

    window.DormGlidePartnerPromo = PartnerPromoBanner;
    window.DormGlidePartnerPromoInfo = { id: PARTNER_PROMO.id, partner: PARTNER_PROMO.partner, code: PARTNER_PROMO.code, endsLabel: PARTNER_PROMO.endsLabel };
})();
