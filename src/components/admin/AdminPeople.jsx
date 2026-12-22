import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { matchesSearch } from "../../lib/adminData.js";
import { Field, Notice } from "../ui.jsx";
import { AdminAvatar, AdminConfirmDialog, AdminDialog, AdminMetric, AdminPageHeader, AdminPanel, AdminSearch } from "./AdminUI.jsx";
import AdminIcon from "./AdminIcon.jsx";
import AdminTable from "./AdminTable.jsx";
import { NewPasswordFields } from "../PasswordField.jsx";
import { newPasswordProblem } from "../../lib/password.js";
import { doorPath } from "../../lib/doorAccess.js";

const ROLES = { platform: "Platform admin", organizer: "Organizer", door: "Door staff" };

export default function AdminPeople() {
  const { user, org, canManage } = useAuth();
  const { db, actions } = useData();
  const platform = user.role === "platform";
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("all");
  const [orgId, setOrgId] = useState("");
  const [dialog, setDialog] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [form, setForm] = useState({ name: "", email: "", role: "organizer", orgId: "", password: "", confirmation: "" });
  const [dialogError, setDialogError] = useState(null);
  const [busy, setBusy] = useState(false);
  const members = db.users.filter((member) => platform || member.orgId === org?.id);
  const orgFor = (id) => db.organizations.find((organization) => organization.id === id);
  const filtered = members.filter((member) => (role === "all" || member.role === role) && (!orgId || member.orgId === orgId) && matchesSearch(query, member.name, member.email, orgFor(member.orgId)?.name));
  const roles = platform ? ["platform", "organizer", "door"] : ["organizer", "door"];

  function openDialog(member) {
    setDialog(member ? { id: member.id } : {});
    setForm({
      name: member?.name || "", email: member?.email || "", role: member?.role || "organizer",
      orgId: member ? member.orgId || "" : org?.id || "", password: "", confirmation: "",
    });
    setDialogError(null);
  }

  function closeDialog() {
    setDialog(null);
    setForm((value) => ({ ...value, password: "", confirmation: "" }));
  }

  async function save(event) {
    event.preventDefault();
    setDialogError(null);
    if (!canManage) return setDialogError("Your organization must be approved before you can make changes.");
    const selectedOrg = form.role === "platform" ? null : (platform ? form.orgId : org?.id);
    if (!form.name.trim() || !form.email.trim() || (form.role !== "platform" && !selectedOrg)) {
      setDialogError("Complete the name, email and organization fields."); return;
    }
    const problem = !dialog.id && newPasswordProblem(form.password, form.confirmation);
    if (problem) return setDialogError(problem);
    setBusy(true);
    try {
      const payload = { name: form.name.trim(), email: form.email.trim(), role: form.role, orgId: selectedOrg };
      if (dialog.id) await actions.updateUser(dialog.id, payload);
      else await actions.createUser({ ...payload, password: form.password });
      closeDialog();
    } catch (err) { setDialogError(err.message); }
    finally { setBusy(false); }
  }

  function requestRemove(member) {
    setDialogError(null);
    setRemoveTarget(member);
  }

  async function remove() {
    if (!removeTarget || !canManage) return;
    setBusy(true); setDialogError(null);
    try { await actions.deleteUser(removeTarget.id); setRemoveTarget(null); }
    catch (err) { setDialogError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <AdminPageHeader title={platform ? "Users & roles" : "Team management"} description={platform ? "Manage account roles and organization memberships." : "Manage organizers and door staff for your organization."} actions={<button className="btn btn-primary" disabled={!canManage} onClick={() => openDialog()}><AdminIcon name="plus" /> {platform ? "Create user" : "Add team member"}</button>} />
      <div className={`admin-metrics${platform ? "" : " admin-metrics-three"}`}>
        <AdminMetric label="Total accounts" value={members.length} icon="users" color="green" note="Registered users" />
        {platform && <AdminMetric label="Platform admins" value={members.filter((member) => member.role === "platform").length} icon="overview" color="purple" note="Platform management" />}
        <AdminMetric label="Organizers" value={members.filter((member) => member.role === "organizer").length} icon="building" color="blue" note="Event management" />
        <AdminMetric label="Door staff" value={members.filter((member) => member.role === "door").length} icon="key" color="gold" note="Event check-in" />
      </div>
      {!platform && org && <DoorStaffLink organization={org} />}
      <AdminPanel title={platform ? "User directory" : "Team members"} description="Search accounts, review roles and update access.">
        <div className="admin-toolbar">
          <AdminSearch value={query} onChange={setQuery} placeholder="Search name or email" label="Search users" />
          <select aria-label="Role" value={role} onChange={(event) => setRole(event.target.value)}><option value="all">All roles</option>{roles.map((item) => <option key={item} value={item}>{ROLES[item]}</option>)}</select>
          {platform && <select aria-label="Organization" value={orgId} onChange={(event) => setOrgId(event.target.value)}><option value="">All organizations</option>{db.organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select>}
        </div>
        <AdminTable rows={filtered} resetKey={`${query}|${role}|${orgId}`} columns={[
          { key: "name", label: "Account", sortValue: (member) => member.name, render: (member) => <div className="admin-identity"><AdminAvatar name={member.name} /><div><strong className="admin-identity-title">{member.name} {member.id === user.id && <span className="badge badge-muted">You</span>}</strong><span className="admin-identity-subtitle">{member.email}</span></div></div> },
          { key: "role", label: "Role", sortValue: (member) => member.role, render: (member) => <span className="badge badge-info">{ROLES[member.role]}</span> },
          ...(platform ? [{ key: "org", label: "Organization", sortValue: (member) => orgFor(member.orgId)?.name, render: (member) => orgFor(member.orgId)?.name || "Platform" }] : []),
          { key: "actions", label: "Actions", className: "actions-cell", render: (member) => <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>{platform && member.role === "door" && member.orgId && <Link className="btn btn-secondary btn-sm" to={doorPath(member.orgId)} target="_blank" rel="noopener noreferrer">Sign-in link <AdminIcon name="external" /></Link>}<button className="btn btn-secondary btn-sm" disabled={busy || !canManage || (!platform && member.id === user.id)} onClick={() => openDialog(member)}>Edit</button><button className="btn btn-danger btn-sm" disabled={busy || !canManage || (!platform && member.id === user.id)} onClick={() => requestRemove(member)}>Remove</button></div> },
        ]} />
      </AdminPanel>
      {dialog && <AdminDialog
        title={dialog.id ? "Edit account" : platform ? "Create user" : "Add team member"}
        subtitle={dialog.id ? "Update account information and access." : "Enter account details and choose the appropriate role."}
        icon="users"
        closeDisabled={busy}
        onClose={closeDialog}
        footer={<>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={closeDialog}>Cancel</button>
          <button type="submit" form="admin-person-form" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : dialog.id ? "Save changes" : platform ? "Create user" : "Add member"}</button>
        </>}
      >
        <form id="admin-person-form" className="form-grid admin-dialog-form" onSubmit={save}>
          <Field label="Name" htmlFor="admin-person-name"><input required id="admin-person-name" maxLength={160} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoComplete="name" placeholder="Enter full name" /></Field>
          <Field label="Email" htmlFor="admin-person-email" hint={dialog.id ? "The current sign-in address" : ""}><input required type="email" id="admin-person-email" maxLength={254} value={form.email} disabled={Boolean(dialog.id)} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="team@example.com" /></Field>
          <Field label="Role" htmlFor="admin-person-role"><select id="admin-person-role" required value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{roles.map((item) => <option key={item} value={item}>{ROLES[item]}</option>)}</select></Field>
          {platform && form.role !== "platform" && <Field label="Organization" htmlFor="admin-person-org"><select required id="admin-person-org" value={form.orgId} onChange={(event) => setForm({ ...form, orgId: event.target.value })}><option value="">Choose organization</option>{db.organizations.map((organization) => <option value={organization.id} key={organization.id}>{organization.name}</option>)}</select></Field>}
          {!dialog.id && <NewPasswordFields
            label="Initial password"
            password={form.password}
            confirmation={form.confirmation}
            setPassword={(password) => setForm((value) => ({ ...value, password }))}
            setConfirmation={(confirmation) => setForm((value) => ({ ...value, confirmation }))}
          />}
          {dialogError && <Notice kind="error">{dialogError}</Notice>}
        </form>
      </AdminDialog>}
      {removeTarget && <AdminConfirmDialog title="Remove account" description={<>Remove <strong>{removeTarget.name}</strong> and their account access? This action cannot be undone.</>} confirmLabel="Remove account" busy={busy} error={dialogError} onConfirm={remove} onClose={() => setRemoveTarget(null)} />}
    </>
  );
}

function DoorStaffLink({ organization }) {
  const input = useRef(null);
  const [copied, setCopied] = useState("");
  const path = doorPath(organization.id);
  const url = new URL(path, window.location.origin).href;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("Link copied");
    } catch {
      input.current?.focus();
      input.current?.select();
      setCopied("Select and copy the link above.");
    }
  }

  return (
    <div className="admin-section-gap">
      <AdminPanel title="Door staff sign-in link" description={`Share this organization’s link with your door staff.`}>
        <div className="admin-door-link">
          <input ref={input} value={url} readOnly aria-label="Door staff sign-in URL" onFocus={(event) => event.target.select()} />
          <button type="button" className="btn btn-primary" onClick={copy}><AdminIcon name="copy" /> Copy link</button>
          <Link className="btn btn-secondary" to={path} target="_blank" rel="noopener noreferrer">Open sign-in <AdminIcon name="external" /></Link>
        </div>
        {copied && <p className="muted" role="status">{copied}</p>}
      </AdminPanel>
    </div>
  );
}
