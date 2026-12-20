import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { toLocalInput, money } from "../../lib/format.js";
import { Card, Notice, Field, StatusBadge, Empty } from "../../components/ui.jsx";
import { AdminConfirmDialog, AdminPageHeader, AdminPanel, AdminProgress } from "../../components/admin/AdminUI.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";
import Poster from "../../components/Poster.jsx";
import { EVENT_CATEGORIES } from "../../lib/eventCategories.js";

const COLORS = ["#2b2a24", "#3a2f5a", "#26423a", "#5a452b", "#4a2b2b", "#2b3a4a"];
const SAMPLE_TIERS = [
  { name: "General Admission", price: "25.00", inventory: 60, maxPerOrder: 8, description: "Standard entry to the event." },
  { name: "Reserved Seat", price: "45.00", inventory: 25, maxPerOrder: 4, description: "Entry with a reserved seat." },
  { name: "VIP", price: "75.00", inventory: 15, maxPerOrder: 2, description: "Premium admission with VIP access." },
];

export default function EventEditor() {
  const { id } = useParams();
  return <EventEditorContent key={id || "new"} id={id} />;
}

function EventEditorContent({ id }) {
  const navigate = useNavigate();
  const { org } = useAuth();
  const { select, actions } = useData();

  const found = id ? select.event(id) : null;
  const existing = found?.orgId === org?.id ? found : null;
  const isNew = !id;

  const [form, setForm] = useState(() =>
    existing
      ? { ...existing, date: toLocalInput(existing.date), contactEmail: existing.contactEmail ?? "", contactPhone: existing.contactPhone ?? "" }
      : {
          title: "",
          description: "",
          category: "",
          venue: "",
          address: "",
          contactEmail: "",
          contactPhone: "",
          date: toLocalInput(new Date(Date.now() + 14 * 86400000).toISOString()),
          capacity: 100,
          coverColor: COLORS[0],
        }
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [coverChoice, setCoverChoice] = useState(undefined);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [coverError, setCoverError] = useState(null);
  const coverChanged = coverChoice !== undefined;
  const savedCover = coverChoice === undefined ? existing?.coverImage : null;

  useEffect(() => {
    if (!coverChoice) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(coverChoice);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverChoice]);

  function chooseCover(file) {
    if (!file || busy) return;
    setCoverError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setCoverError("Choose a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCoverError("Choose an image of 5 MB or less.");
      return;
    }
    setCoverChoice(file);
  }

  if (id && !existing) {
    return <Notice kind="error">Event not found.</Notice>;
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    if (!form.title.trim()) return setErr("Title is required.");
    if (!form.date || !Number.isFinite(new Date(form.date).getTime())) return setErr("Choose a valid date and time.");
    setBusy(true);
    const payload = {
      orgId: org.id,
      title: form.title.trim(),
      description: form.description,
      category: form.category,
      venue: form.venue,
      address: form.address,
      contactEmail: form.contactEmail.trim(),
      contactPhone: form.contactPhone.trim(),
      date: new Date(form.date).toISOString(),
      capacity: Number(form.capacity) || 0,
      coverColor: form.coverColor,
      removeCover: coverChoice === null,
    };
    try {
      if (isNew) {
        const created = await actions.createEvent(payload, coverChoice);
        navigate(`/organizer/events/${created.id}`, { replace: true });
      } else {
        await actions.updateEvent(id, payload, coverChoice);
        setCoverChoice(undefined);
        setCoverError(null);
        setMsg("Changes saved.");
      }
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function publishToggle() {
    const next = existing.status === "published" ? "draft" : "published";
    setBusy(true);
    setErr(null);
    try { await actions.setEventStatus(id, next); }
    catch (error) { setErr(error.message); }
    finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true);
    setDeleteError(null);
    try {
      await actions.deleteEvent(id);
      navigate("/organizer/events", { replace: true });
    } catch (error) { setDeleteError(error.message); }
    finally { setBusy(false); }
  }

  const tiers = existing ? select.tiersFor(existing.id) : [];

  return (
    <>
      <Link className="admin-back-link" to="/organizer/events"><AdminIcon name="back" /> Events</Link>
      <AdminPageHeader
        title={isNew ? "Create an event" : form.title || "Edit event"}
        description={isNew ? "Add your event details, then configure your tickets." : "Manage event information, publishing and ticket inventory."}
        actions={existing && (
          <>
            <StatusBadge status={existing.status} />
            <Link to={{ pathname: "/organizer/orders", search: `?${new URLSearchParams({ eventId: existing.id })}` }} className="btn btn-secondary">
              <AdminIcon name="orders" /> View bookings
            </Link>
            {existing.status === "published" && org?.status === "active" && (
              <Link to={`/events/${existing.slug}`} className="btn btn-secondary">View event <AdminIcon name="external" /></Link>
            )}
            <button className="btn btn-primary" onClick={publishToggle} disabled={busy || coverChanged || existing.status === "cancelled"}>
              {existing.status === "published" ? "Unpublish" : "Publish"}
            </button>
          </>
        )}
      />
      <div className="admin-event-editor-grid">
      <AdminPanel title="Event information" description="Set the title, description, schedule and venue.">
      <form onSubmit={save}>
        <div className="form-grid">
          <Field label="Title" htmlFor="t">
            <input id="t" required value={form.title} onChange={set("title")} placeholder="Event name" />
          </Field>
          <Field label="Description" htmlFor="d">
            <textarea id="d" value={form.description} onChange={set("description")} />
          </Field>
          <div className="form-2col">
            <Field label="Category" htmlFor="c">
              <input id="c" list="event-categories" value={form.category} onChange={set("category")} placeholder="Music, Gala, Arts…" />
              <datalist id="event-categories">{EVENT_CATEGORIES.map((category) => <option key={category} value={category} />)}</datalist>
            </Field>
            <Field label="Date & time" htmlFor="dt">
              <input id="dt" required type="datetime-local" value={form.date} onChange={set("date")} />
            </Field>
            <Field label="Venue" htmlFor="v">
              <input id="v" value={form.venue} onChange={set("venue")} />
            </Field>
            <Field label="Address" htmlFor="a">
              <input id="a" value={form.address} onChange={set("address")} />
            </Field>
            <Field label="Capacity" htmlFor="cap">
              <input id="cap" type="number" min="0" value={form.capacity} onChange={set("capacity")} />
            </Field>
            <Field label="Cover colour">
              <div className="row">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, coverColor: c }))}
                    aria-label={`Colour ${c}`}
                    style={{
                      width: 36, height: 36, minHeight: 0, padding: 0, borderRadius: 8,
                      background: c, border: form.coverColor === c ? "3px solid var(--green-btn)" : "1px solid var(--line)",
                    }}
                  />
                ))}
              </div>
            </Field>
          </div>
          <fieldset className="admin-event-contact" aria-describedby="event-contact-note">
            <legend>Public contact details</legend>
            <p className="muted" id="event-contact-note">These details appear on the event’s public contact page.</p>
            <div className="form-2col">
              <Field label="Public contact email" htmlFor="event-contact-email">
                <input id="event-contact-email" type="email" autoComplete="section-event email" required={isNew} maxLength={254} value={form.contactEmail} onChange={set("contactEmail")} placeholder="events@example.com" />
              </Field>
              <Field label="Public contact phone" htmlFor="event-contact-phone" hint="Include the country code.">
                <input id="event-contact-phone" type="tel" autoComplete="section-event tel" required={isNew} maxLength={40} value={form.contactPhone} onChange={set("contactPhone")} placeholder="+91" />
              </Field>
            </div>
          </fieldset>
          {err && <Notice kind="error">{err}</Notice>}
          {msg && <Notice kind="success">{msg}</Notice>}
          <div className="row">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? "Saving…" : isNew ? "Create event" : "Save changes"}
            </button>
            {existing && (
                <button type="button" className="btn btn-danger" disabled={busy} onClick={() => { setDeleteError(null); setDeleteOpen(true); }}>Delete event</button>
            )}
          </div>
        </div>
      </form>
      </AdminPanel>
      <AdminPanel title="Event preview" description="Preview the event card as you edit.">
        <div className="admin-event-preview">
          <div className="admin-event-preview-cover"><Poster category={form.category} color={form.coverColor} slug={existing?.slug} coverImage={savedCover} previewUrl={coverChoice ? previewUrl : null} title={form.title} /></div>
          <div className="admin-event-preview-content"><small>{form.category || "Category"}</small><h3>{form.title || "Your event title"}</h3><p>{form.venue || "Venue"}{form.date && Number.isFinite(new Date(form.date).getTime()) ? ` · ${new Date(form.date).toLocaleDateString()}` : ""}</p></div>
        </div>
        <EventCoverPicker
          file={coverChoice}
          hasSavedCover={Boolean(existing?.coverImage)}
          busy={busy}
          error={coverError}
          onChoose={chooseCover}
          onRemove={() => { setCoverChoice(existing?.coverImage ? null : undefined); setCoverError(null); }}
          onUndo={() => { setCoverChoice(undefined); setCoverError(null); }}
          isNew={isNew}
        />
        {existing && <div style={{ marginTop: 18 }}><AdminProgress value={tiers.reduce((sum, tier) => sum + tier.sold, 0)} total={tiers.reduce((sum, tier) => sum + tier.inventory, 0)} label="Ticket inventory sold" /></div>}
      </AdminPanel>
      </div>

      {isNew ? (
        <Notice kind="info">Save the event first, then add ticket tiers.</Notice>
      ) : (
        <TierManager eventId={existing.id} tiers={tiers} capacity={existing.capacity} />
      )}
      {deleteOpen && existing && <AdminConfirmDialog title="Delete event" description={<>Delete <strong>{existing.title}</strong> and its tickets, orders and ticket tiers? This action cannot be undone.</>} confirmLabel="Delete event" busy={busy} error={deleteError} onConfirm={remove} onClose={() => setDeleteOpen(false)} />}
    </>
  );
}

function EventCoverPicker({ file, hasSavedCover, busy, error, onChoose, onRemove, onUndo, isNew }) {
  const [dragging, setDragging] = useState(false);
  const hasCover = Boolean(file) || (file === undefined && hasSavedCover);

  return (
    <section className="admin-cover-picker">
      <h3>Event cover image</h3>
      <label
        className={`admin-cover-dropzone${dragging ? " is-dragging" : ""}`}
        onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!busy) onChoose(event.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Upload event cover image"
          disabled={busy}
          onChange={(event) => {
            onChoose(event.target.files[0]);
            event.target.value = "";
          }}
        />
        <span className="admin-cover-upload-icon"><AdminIcon name="image" /></span>
        <span><strong>{hasCover ? "Replace image" : "Upload an image"}</strong><small>Drag and drop or browse files</small></span>
      </label>
      <p className="admin-cover-hint">JPG, PNG or WebP · up to 5 MB. Landscape images around 1600 × 900 work best.</p>
      {file && <p className="admin-cover-filename">{file.name}</p>}
      {error && <Notice kind="error">{error}</Notice>}
      {(hasCover || (hasSavedCover && file !== undefined)) && (
        <div className="row">
          {hasCover && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={onRemove}>Remove image</button>}
          {hasSavedCover && file !== undefined && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={onUndo}>Undo change</button>}
        </div>
      )}
      {file !== undefined && <p role="status" className="admin-cover-hint">{isNew ? "The image will be saved when you create the event." : "Save changes to update the image on the public website."}</p>}
    </section>
  );
}

function TierManager({ eventId, tiers, capacity }) {
  const { actions } = useData();
  const blank = { name: "", description: "", price: "", inventory: "", maxPerOrder: 8 };
  const [draft, setDraft] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [err, setErr] = useState(null);
  const [adding, setAdding] = useState(false);
  const remaining = Math.max(0, capacity - tiers.reduce((total, tier) => total + tier.inventory, 0));

  const setD = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  async function add(e) {
    e.preventDefault();
    if (adding) return;
    setErr(null);
    if (!draft.name.trim()) return setErr("Tier name is required.");
    setAdding(true);
    try {
      await actions.createTier({
        eventId,
        name: draft.name.trim(),
        description: draft.description,
        priceCents: Math.round(Number(draft.price || 0) * 100),
        inventory: Number(draft.inventory || 0),
        maxPerOrder: Number(draft.maxPerOrder || 1),
      });
      setDraft(blank);
    } catch (error) {
      setErr(error.message);
    } finally {
      setAdding(false);
    }
  }

  async function saveEdit(t) {
    await actions.updateTier(t.id, {
      name: editing.name,
      description: editing.description,
      priceCents: Math.round(Number(editing.price) * 100),
      inventory: Number(editing.inventory),
      maxPerOrder: Number(editing.maxPerOrder),
    });
    setEditing(null);
  }

  return (
    <Card title="Ticket tiers" className="" >
      {tiers.length > 0 && (
        <div className="table-wrap" style={{ marginBottom: "var(--sp-5)" }}>
          <table className="table">
            <thead>
              <tr><th>Name</th><th>Price</th><th>Sold / Inventory</th><th>Max/order</th><th></th></tr>
            </thead>
            <tbody>
              {tiers.map((t) =>
                editing?.id === t.id ? (
                  <tr key={t.id}>
                    <td><input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></td>
                    <td><input type="number" step="0.01" value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value })} /></td>
                    <td><input type="number" value={editing.inventory} onChange={(e) => setEditing({ ...editing, inventory: e.target.value })} /></td>
                    <td><input type="number" value={editing.maxPerOrder} onChange={(e) => setEditing({ ...editing, maxPerOrder: e.target.value })} /></td>
                    <td>
                      <div className="row" style={{ flexWrap: "nowrap" }}>
                        <button className="btn btn-primary btn-sm" onClick={() => saveEdit(t)}>Save</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.name}</strong>
                      {t.description && <div className="muted" style={{ fontSize: "var(--fs-13)" }}>{t.description}</div>}
                    </td>
                    <td>{t.priceCents ? money(t.priceCents) : "Free"}</td>
                    <td>{t.sold} / {t.inventory}</td>
                    <td>{t.maxPerOrder}</td>
                    <td style={{ textAlign: "right" }}>
                      <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => setEditing({ id: t.id, name: t.name, description: t.description, price: (t.priceCents / 100).toString(), inventory: t.inventory.toString(), maxPerOrder: t.maxPerOrder.toString() })}>Edit</button>
                        <button className="btn btn-danger btn-sm" onClick={() => actions.deleteTier(t.id)} disabled={t.sold > 0} title={t.sold > 0 ? "Can't delete — tickets sold" : ""}>Delete</button>
                      </div>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      )}

      <section className="admin-tier-examples" aria-label="Sample ticket types">
        <h3>Sample ticket types</h3>
        <p className="muted">Choose an example to fill in the ticket details below.</p>
        <div className="admin-tier-example-grid">
          {SAMPLE_TIERS.map((sample) => {
            const inventory = capacity > 0 ? Math.min(sample.inventory, remaining) : sample.inventory;
            return (
              <button key={sample.name} type="button" className="admin-tier-example" disabled={adding}
                onClick={() => { setDraft({ ...sample, inventory: String(inventory) }); setErr(null); }}>
                <span className="admin-tier-example-icon"><AdminIcon name="ticket" /></span>
                <span className="admin-tier-example-info">
                  <strong>{sample.name}</strong>
                  <small>{sample.description}</small>
                  <span>{inventory} tickets · {sample.maxPerOrder} per order</span>
                </span>
                <span className="admin-tier-example-price">{money(Math.round(Number(sample.price) * 100))}</span>
              </button>
            );
          })}
        </div>
      </section>
      <form onSubmit={add} className="form-grid">
        <h3 style={{ marginTop: 0 }}>Add a tier</h3>
        <div className="form-2col">
          <Field label="Name" htmlFor="new-tier-name"><input required id="new-tier-name" value={draft.name} onChange={setD("name")} placeholder="General Admission" /></Field>
          <Field label="Price (USD)" htmlFor="new-tier-price"><input id="new-tier-price" type="number" step="0.01" min="0" value={draft.price} onChange={setD("price")} placeholder="25.00" /></Field>
          <Field label="Inventory" htmlFor="new-tier-inventory"><input id="new-tier-inventory" type="number" min="0" value={draft.inventory} onChange={setD("inventory")} placeholder="100" /></Field>
          <Field label="Max per order" htmlFor="new-tier-max"><input id="new-tier-max" type="number" min="1" value={draft.maxPerOrder} onChange={setD("maxPerOrder")} /></Field>
        </div>
        <Field label="Description" htmlFor="new-tier-description"><input id="new-tier-description" value={draft.description} onChange={setD("description")} placeholder="What's included" /></Field>
        {err && <Notice kind="error">{err}</Notice>}
        <div><button className="btn btn-primary" disabled={adding}><AdminIcon name="plus" /> {adding ? "Adding…" : "Add tier"}</button></div>
      </form>
    </Card>
  );
}
