// Ride split board (Glyde). A student posts a trip they plan to take by Uber,
// Lyft or taxi; other students on the same campus join until the seats are
// full; everyone pays their share to whoever booked the ride. DormGlide only
// matches riders: it never books transport and never handles money.
//
// Data: window.DormGlideGlyde ride helpers (ride_splits + ride_split_riders,
// migration 29). If those tables are not there yet the board renders nothing
// and tells the parent through onAvailability(false).
const RideSplitBoard = ({ currentUser, onShowAuth, onAvailability }) => {
    const glyde = window.DormGlideGlyde;
    const toast = window.DormGlideToast || { success: () => {}, error: () => {}, warning: () => {}, info: () => {} };

    const campusOrigin = currentUser?.schoolName ? `${currentUser.schoolName} campus` : 'Campus';
    const blankForm = () => ({ origin: campusOrigin, destination: '', date: '', time: '', flexNote: '', seats: '3', estFare: '', note: '' });

    const [rides, setRides] = React.useState([]);
    const [available, setAvailable] = React.useState(null);
    const [showForm, setShowForm] = React.useState(false);
    const [form, setForm] = React.useState(blankForm);
    const [posting, setPosting] = React.useState(false);
    const [busyId, setBusyId] = React.useState(null);
    const [chat, setChat] = React.useState(null);

    const load = React.useCallback(async () => {
        if (!glyde?.fetchRideSplits) { setAvailable(false); return; }
        const result = await glyde.fetchRideSplits();
        setAvailable(Boolean(result?.available));
        setRides(Array.isArray(result?.rides) ? result.rides : []);
    }, [currentUser?.id]);

    React.useEffect(() => { load(); }, [load]);
    React.useEffect(() => { if (available !== null && onAvailability) onAvailability(available); }, [available]);

    // Keep the "From" default in step with the campus once the profile loads.
    React.useEffect(() => {
        setForm((prev) => (prev.origin === 'Campus' && campusOrigin !== 'Campus') ? { ...prev, origin: campusOrigin } : prev);
    }, [campusOrigin]);

    const requireLogin = (mode = 'login') => {
        if (currentUser) return true;
        if (onShowAuth) onShowAuth(mode);
        return false;
    };

    const routeLabel = (ride) => `${ride.origin} → ${ride.destination}`;
    const todayIso = () => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    };

    // Best effort: tell the other person in chat, so they hear about it even
    // if they never reopen the board. A failure here never blocks the action.
    const notify = async (ride, receiverId, body) => {
        try {
            if (!window.DormGlideChat?.sendMessage || !currentUser?.id || !receiverId) return;
            await window.DormGlideChat.sendMessage({
                productId: `ride_${ride.id}`,
                senderId: currentUser.id,
                receiverId,
                body,
                productTitle: `Ride split: ${routeLabel(ride)}`
            });
        } catch (error) {
            console.warn('[DormGlide] Ride split notice not sent:', error);
        }
    };

    const submitRide = async (event) => {
        event.preventDefault();
        if (!requireLogin('login')) return;
        if (!form.origin.trim() || !form.destination.trim() || !form.date || !form.time) {
            toast.warning('Add where you are going, the date and the time.');
            return;
        }
        const departAt = new Date(`${form.date}T${form.time}`);
        if (Number.isNaN(departAt.getTime()) || departAt.getTime() <= Date.now()) {
            toast.warning('Pick a departure time in the future.');
            return;
        }
        setPosting(true);
        try {
            const result = await glyde.createRideSplit({
                userId: currentUser.id,
                posterName: currentUser.name || '',
                origin: form.origin,
                destination: form.destination,
                departAt: departAt.toISOString(),
                flexNote: form.flexNote,
                seats: form.seats,
                estFare: form.estFare,
                note: form.note
            });
            if (!result?.success) { toast.error(result?.message || 'Could not post your ride.'); return; }
            toast.success('Posted! Students going the same way can now join.');
            setForm(blankForm());
            setShowForm(false);
            await load();
        } finally {
            setPosting(false);
        }
    };

    const joinRide = async (ride) => {
        if (!requireLogin('login')) return;
        setBusyId(ride.id);
        try {
            const result = await glyde.joinRideSplit({ rideId: ride.id, userId: currentUser.id, riderName: currentUser.name || '' });
            if (!result?.success) { toast.error(result?.message || 'Could not join this ride.'); await load(); return; }
            if (!result.already) {
                await notify(ride, ride.userId, `👋 I joined your ride split: ${routeLabel(ride)}, ${glyde.formatRideTime(ride.departAt)}.`);
            }
            toast.success(`You're in! ${ride.posterName || 'The poster'} has been told in chat.`);
            await load();
            setChat({ ride, participant: { id: ride.userId, name: ride.posterName || 'Student' } });
        } finally {
            setBusyId(null);
        }
    };

    const leaveRide = async (ride) => {
        if (!window.confirm('Leave this ride? Your seat opens up for someone else.')) return;
        setBusyId(ride.id);
        try {
            const result = await glyde.leaveRideSplit({ rideId: ride.id, userId: currentUser.id });
            if (!result?.success) { toast.error('Could not leave the ride. Please try again.'); return; }
            await notify(ride, ride.userId, `I had to drop out of the ride split: ${routeLabel(ride)}, ${glyde.formatRideTime(ride.departAt)}. Sorry!`);
            toast.success('You left the ride.');
            await load();
        } finally {
            setBusyId(null);
        }
    };

    const removeRider = async (ride, rider) => {
        if (!window.confirm(`Remove ${rider.name} from this ride?`)) return;
        setBusyId(ride.id);
        try {
            const result = await glyde.leaveRideSplit({ rideId: ride.id, userId: rider.userId });
            if (!result?.success) { toast.error('Could not remove the rider.'); return; }
            await notify(ride, rider.userId, `I had to take you off the ride split: ${routeLabel(ride)}, ${glyde.formatRideTime(ride.departAt)}.`);
            toast.success('Rider removed.');
            await load();
        } finally {
            setBusyId(null);
        }
    };

    const closeRide = async (ride) => {
        const warn = ride.riders.length > 0 ? ' Message your riders first if plans changed.' : '';
        if (!window.confirm(`Take this ride off the board?${warn}`)) return;
        setBusyId(ride.id);
        try {
            const result = await glyde.closeRideSplit({ rideId: ride.id, userId: currentUser.id });
            if (result?.success) { toast.success('Ride closed.'); await load(); }
            else toast.error('Could not close the ride.');
        } finally {
            setBusyId(null);
        }
    };

    if (!available) return null;

    const field = (label, input) => React.createElement('div', { className: 'form-group' },
        React.createElement('label', null, label), input);
    const setField = (key) => (event) => setForm({ ...form, [key]: event.target.value });

    return React.createElement('section', { className: 'glyde-board ride-board', id: 'glyde-rides' },
        React.createElement('div', { className: 'glyde-board-head' },
            React.createElement('div', null,
                React.createElement('h2', null, '🚕 Ride split'),
                React.createElement('p', null, 'Heading to the airport or into town? Post your trip and split the Uber with students going the same way.')
            ),
            !showForm && React.createElement('button', {
                className: 'btn btn-primary',
                onClick: () => { if (requireLogin('login')) setShowForm(true); }
            }, 'Post a ride')
        ),

        showForm && React.createElement('form', { className: 'glyde-request-form ride-form', onSubmit: submitRide },
            React.createElement('div', { className: 'form-row ride-route-row' },
                field('From *', React.createElement('input', {
                    type: 'text', maxLength: 80, required: true, placeholder: 'e.g. Slayter Union',
                    value: form.origin, onChange: setField('origin')
                })),
                React.createElement('button', {
                    type: 'button', className: 'ride-swap', title: 'Swap From and To', 'aria-label': 'Swap From and To',
                    onClick: () => setForm({ ...form, origin: form.destination, destination: form.origin })
                }, '⇄'),
                field('To *', React.createElement('input', {
                    type: 'text', maxLength: 80, required: true, placeholder: 'e.g. CMH airport', list: 'ride-destinations',
                    value: form.destination, onChange: setField('destination')
                })),
                React.createElement('datalist', { id: 'ride-destinations' },
                    (glyde.RIDE_DESTINATIONS || []).map((name) => React.createElement('option', { key: name, value: name })))
            ),
            React.createElement('div', { className: 'form-row' },
                field('Date *', React.createElement('input', {
                    type: 'date', required: true, min: todayIso(), value: form.date, onChange: setField('date')
                })),
                field('Leaving at *', React.createElement('input', {
                    type: 'time', required: true, value: form.time, onChange: setField('time')
                }))
            ),
            React.createElement('div', { className: 'form-row' },
                field('Seats to fill *', React.createElement('select', { value: form.seats, onChange: setField('seats') },
                    [1, 2, 3, 4, 5].map((n) => React.createElement('option', { key: n, value: String(n) },
                        `${n} more rider${n === 1 ? '' : 's'}`)))),
                field('Estimated total fare (optional)', React.createElement('input', {
                    type: 'number', inputMode: 'decimal', min: 1, max: 1000, step: 1, placeholder: 'e.g. 60',
                    value: form.estFare, onChange: setField('estFare')
                }))
            ),
            field('How flexible are you? (optional)', React.createElement('input', {
                type: 'text', maxLength: 60, placeholder: 'e.g. can leave up to 1 hour earlier',
                value: form.flexNote, onChange: setField('flexNote')
            })),
            field('Notes (optional)', React.createElement('textarea', {
                rows: 2, maxLength: 300, placeholder: 'Flight time, luggage, pickup spot, anything riders should know',
                value: form.note, onChange: setField('note')
            })),
            React.createElement('div', { className: 'deal-actions' },
                React.createElement('button', { type: 'submit', className: 'btn btn-primary', disabled: posting },
                    posting && React.createElement('i', { className: 'fas fa-spinner fa-spin' }), 'Post ride'),
                React.createElement('button', { type: 'button', className: 'btn btn-secondary', onClick: () => setShowForm(false) }, 'Cancel')
            )
        ),

        rides.length === 0
            ? React.createElement('p', { className: 'glyde-board-empty' },
                currentUser
                    ? 'No rides posted yet. Going home for break? Post yours and fill the car.'
                    : 'Log in to see rides posted by students on your campus.')
            : React.createElement('div', { className: 'glyde-request-list' },
                rides.map((ride) => {
                    const mine = currentUser?.id === ride.userId;
                    const joined = !mine && ride.riders.some((rider) => rider.userId === currentUser?.id);
                    const left = new Date(ride.departAt).getTime() <= Date.now();
                    const full = ride.seatsLeft <= 0;
                    const share = glyde.rideShare(ride);
                    const busy = busyId === ride.id;
                    const pill = left ? ['is-closed', 'Left']
                        : mine ? ['is-mine', 'Your ride']
                        : joined ? ['is-mine', "You're in"]
                        : full ? ['is-closed', 'Full']
                        : ['is-open', `${ride.seatsLeft} seat${ride.seatsLeft === 1 ? '' : 's'} left`];
                    return React.createElement('article', { key: ride.id, className: 'glyde-request-card ride-card' },
                        React.createElement('div', { className: 'glyde-request-main' },
                            React.createElement('span', { className: `ride-pill ${pill[0]}` }, pill[1]),
                            React.createElement('h3', null, `🚕 ${routeLabel(ride)}`),
                            React.createElement('p', { className: 'ride-when' },
                                `🗓️ ${glyde.formatRideTime(ride.departAt)}`,
                                ride.flexNote ? ` · ${ride.flexNote}` : ''),
                            share && React.createElement('p', { className: 'ride-fare' },
                                `💵 About ${share.total} total`,
                                share.ridersNow > 1 ? ` · ${share.now} each with ${share.ridersNow} riders` : '',
                                share.ridersFull > share.ridersNow ? ` · ${share.full} each if full` : ''),
                            ride.note && React.createElement('p', { className: 'glyde-request-details' }, ride.note),
                            React.createElement('div', { className: 'ride-riders' },
                                React.createElement('span', { className: 'ride-rider is-poster' }, `${ride.posterName || 'A student'} (posted)`),
                                ride.riders.map((rider) => React.createElement('span', { key: rider.userId, className: 'ride-rider' },
                                    rider.name,
                                    mine && React.createElement('button', {
                                        type: 'button', className: 'ride-rider-btn', title: `Message ${rider.name}`, 'aria-label': `Message ${rider.name}`,
                                        onClick: () => setChat({ ride, participant: { id: rider.userId, name: rider.name } })
                                    }, '💬'),
                                    mine && React.createElement('button', {
                                        type: 'button', className: 'ride-rider-btn', title: `Remove ${rider.name}`, 'aria-label': `Remove ${rider.name}`,
                                        disabled: busy, onClick: () => removeRider(ride, rider)
                                    }, '✕')
                                ))
                            )
                        ),
                        React.createElement('div', { className: 'glyde-request-actions' },
                            mine
                                ? React.createElement('button', { className: 'btn btn-sm btn-secondary', disabled: busy, onClick: () => closeRide(ride) }, 'Close ride')
                                : joined
                                    ? React.createElement(React.Fragment, null,
                                        React.createElement('button', { className: 'btn btn-sm btn-primary',
                                            onClick: () => setChat({ ride, participant: { id: ride.userId, name: ride.posterName || 'Student' } }) }, '💬 Chat'),
                                        React.createElement('button', { className: 'btn btn-sm btn-secondary', disabled: busy, onClick: () => leaveRide(ride) }, 'Leave'))
                                    : React.createElement('button', { className: 'btn btn-sm btn-primary', disabled: busy || full || left, onClick: () => joinRide(ride) },
                                        full ? 'Full' : left ? 'Left' : 'Join ride'),
                            !mine && currentUser && window.DormGlideReportButton && React.createElement(window.DormGlideReportButton, {
                                targetType: 'ride', targetId: ride.id, currentUser, compact: true
                            })
                        )
                    );
                })
            ),

        React.createElement('p', { className: 'ride-rule' },
            '🛡️ Riders are verified students on your campus. One rider books the Uber, Lyft or taxi, and everyone pays their share straight to that rider. ',
            React.createElement('strong', null, 'DormGlide never books rides or handles money.')),

        // Ride-scoped chat thread (no listing behind it)
        chat && currentUser && React.createElement(ChatModal, {
            product: {
                id: `ride_${chat.ride.id}`,
                title: `Ride split: ${routeLabel(chat.ride)} · ${glyde.formatRideTime(chat.ride.departAt)}`,
                price: null,
                sellerId: chat.ride.userId,
                sellerName: chat.ride.posterName || 'Student',
                images: []
            },
            currentUser,
            participant: chat.participant,
            dealKind: 'ride',
            onClose: () => setChat(null)
        })
    );
};

window.DormGlideRideSplitBoard = RideSplitBoard;
