// Rich sample-data generator (fictional). Produces a consistent dataset across
// every panel: organizations in all statuses, users in every role, events that
// are draft / published / cancelled, and realistic orders + tickets (some
// already checked in) so the dashboards and guest lists look populated.
//
// Run via `npm run db:init` (after schema.sql) — it TRUNCATEs first, so it is
// safe to re-run for a clean slate.
import { pool } from "./pool.js";
import { upgradeTickets } from "./ticket-references.js";

// ---------- small helpers ----------
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (arr) => arr[rand(0, arr.length - 1)];
const chance = (p) => Math.random() < p;
const DAY = 86400000;
const iso = (offsetDays, jitterH = 0) =>
  new Date(Date.now() + offsetDays * DAY + jitterH * 3600000).toISOString();

let n = 0;
const id = (p) => `${p}_${(n++).toString(36).padStart(4, "0")}`;

const FIRST = [
  "Aarav", "Priya", "Daniel", "Mei", "Sofia", "Liam", "Noah", "Ava", "Rhea",
  "Arjun", "Ivy", "Marcus", "Zara", "Ken", "Lucia", "Omar", "Hana", "Tomas",
  "Nadia", "Felix", "Grace", "Deepa", "Carlos", "Yuki", "Elena", "Sam", "Isla",
];
const LAST = [
  "Kapoor", "Nguyen", "Rivera", "Chen", "Patel", "Okafor", "Silva", "Kim",
  "Haddad", "Rossi", "Müller", "Santos", "Ahmed", "Johnson", "Verma", "Costa",
  "Larsen", "Mbeki", "Tan", "Flores",
];
const person = () => `${pick(FIRST)} ${pick(LAST)}`;
const emailOf = (name, dom) =>
  `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${dom}`;

const ticketCode = (title, i) => {
  const prefix = (title || "TKT").replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase() || "TKT";
  const r = () => Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${r()}-${r().slice(0, 2)}${i.toString(36).toUpperCase()}`;
};

// ---------- organizations ----------
const ORGS = [
  { id: "org_maple", name: "Maple Lantern Collective", slug: "maple-lantern", status: "active", dom: "maple-lantern.example.com",
    description: "Independent music and arts nights across the city. Intimate venues, local talent." },
  { id: "org_sree", name: "Sree Events", slug: "sree-events", status: "active", dom: "sree-events.example.com",
    description: "Large-scale cultural celebrations, concerts and New Year galas." },
  { id: "org_lumen", name: "Lumen Theatre Company", slug: "lumen-theatre", status: "active", dom: "lumen-theatre.example.com",
    description: "Contemporary stage productions and play readings in a 200-seat black box." },
  { id: "org_velocity", name: "Velocity Sports Club", slug: "velocity-sports", status: "active", dom: "velocity-sports.example.com",
    description: "Community 10Ks, cycling sportives and indoor tournaments." },
  { id: "org_harbor", name: "Harbor Tech Talks", slug: "harbor-tech", status: "pending", dom: "harbor-tech.example.com",
    description: "Monthly developer meetups and an annual conference." },
  { id: "org_crescent", name: "Crescent Food Festival", slug: "crescent-food", status: "pending", dom: "crescent-food.example.com",
    description: "A weekend street-food and night-market celebration." },
  { id: "org_aurora", name: "Aurora Film Society", slug: "aurora-film", status: "inactive", dom: "aurora-film.example.com",
    description: "Classic and arthouse screenings — currently on hiatus." },
];

// ---------- events (orgId, templates) ----------
const COLORS = ["#2b2a24", "#3a2f5a", "#26423a", "#5a452b", "#4a2b2b", "#2b3a4a", "#432b4a", "#2b4a3f"];
// [org, title, category, venue, address, dayOffset, status, capacity]
const EVENTS = [
  ["org_sree", "New Year Gala 2027", "Gala", "Grand Harbor Ballroom", "120 Pier Road, Downtown", 18, "published", 500],
  ["org_sree", "Diwali Night of Lights", "Festival", "Civic Convention Centre", "5 Civic Plaza", 44, "published", 800],
  ["org_sree", "Summer Classical Series", "Concert", "Riverside Amphitheatre", "River Walk East", -40, "published", 600],
  ["org_maple", "Late Night Jazz Session", "Music", "The Lantern Room", "8 Alder Street", 9, "published", 90],
  ["org_maple", "Spring Art Walk", "Arts", "Riverside District", "Meet at Alder & 2nd", 32, "draft", 150],
  ["org_maple", "Acoustic Open Mic", "Music", "The Lantern Room", "8 Alder Street", -12, "published", 80],
  ["org_maple", "Winter Poetry Evening", "Arts", "Corner Bookshop", "41 Birch Lane", 27, "published", 60],
  ["org_lumen", "A Doll's House — Revival", "Theatre", "Lumen Black Box", "22 Theatre Row", 15, "published", 200],
  ["org_lumen", "New Writing Festival", "Theatre", "Lumen Black Box", "22 Theatre Row", 50, "draft", 200],
  ["org_lumen", "Midnight Shakespeare", "Theatre", "Lumen Black Box", "22 Theatre Row", -5, "published", 200],
  ["org_velocity", "City Half Marathon", "Sports", "Lakeside Start Line", "Lakeside Park", 60, "published", 1200],
  ["org_velocity", "Indoor Climbing Cup", "Sports", "Velocity Arena", "90 Summit Way", 21, "published", 180],
  ["org_velocity", "Charity Spin-a-thon", "Sports", "Velocity Arena", "90 Summit Way", -20, "cancelled", 150],
  ["org_aurora", "Hitchcock Retrospective", "Film", "Aurora Screening Room", "3 Marquee Street", 25, "draft", 120],
];

// per-event tier templates by category
const TIERS = {
  Gala: [
    ["General Admission", "Entry, welcome drink and dance floor access.", 7500, 8],
    ["VIP Table (seats 10)", "Reserved table for ten, bottle service and plated dinner.", 120000, 2],
    ["Balcony Seat", "Reserved balcony seating with a view of the stage.", 15000, 6],
  ],
  Festival: [
    ["Day Pass", "All-day entry to stalls and stages.", 2000, 10],
    ["Weekend Pass", "Both days plus priority entry.", 3500, 10],
    ["Family Pack (4)", "Entry for four, any one day.", 6500, 4],
  ],
  Concert: [
    ["Lawn", "General lawn admission, bring a blanket.", 3000, 10],
    ["Reserved Seat", "Assigned seat under the shell.", 6000, 6],
  ],
  Music: [
    ["Standing", "General standing admission.", 2500, 6],
    ["Reserved Seat", "A reserved seat near the stage.", 4500, 4],
  ],
  Arts: [
    ["Entry", "General entry.", 1800, 10],
    ["Supporter", "Entry plus a donation to local artists.", 3500, 6],
  ],
  Theatre: [
    ["Stalls", "Main floor seating.", 5000, 6],
    ["Premium", "Front rows, best view.", 8000, 4],
    ["Concession", "Students and seniors.", 3000, 6],
  ],
  Sports: [
    ["Entry", "Race or event entry.", 4000, 4],
    ["Entry + Tee", "Entry with an event T-shirt.", 5500, 4],
    ["Spectator", "Spectator access.", 1000, 10],
  ],
  Film: [
    ["Single Film", "One screening.", 1500, 6],
    ["Festival Pass", "All screenings.", 6000, 4],
  ],
};

export async function seed() {
  const client = pool;
  await client.query(
    `TRUNCATE tickets, order_items, orders, ticket_tiers, events,
              door_pins, promos, app_users, organizations RESTART IDENTITY CASCADE`
  );

  // --- organizations ---
  for (let i = 0; i < ORGS.length; i++) {
    const o = ORGS[i];
    await client.query(
      `INSERT INTO organizations (id, name, slug, description, contact_email, website, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [o.id, o.name, o.slug, o.description, `hello@${o.dom}`,
        o.status === "pending" ? "" : `https://${o.dom}`, o.status, iso(-200 + i * 12)]
    );
  }

  // --- users ---
  const users = [
    ["u_admin", "admin@example.com", "Platform Admin", "platform", null],
    ["u_admin2", "ops@example.com", "Jordan Ellis", "platform", null],
  ];
  // one primary organizer per org (for active + pending), extra staff for active orgs
  for (const o of ORGS) {
    users.push([`u_${o.slug}`, `organizer@${o.dom}`, person(), "organizer", o.id]);
    if (o.status === "active") {
      users.push([id("u"), emailOf(person(), o.dom), person(), "organizer", o.id]);
      users.push([id("u"), `door1@${o.dom}`, person(), "door", o.id]);
      if (chance(0.6)) users.push([id("u"), `door2@${o.dom}`, person(), "door", o.id]);
    }
  }
  // Keep the stable demo accounts the README documents.
  const override = {
    "organizer@maple-lantern.example.com": ["u_maple", "Rhea Kapoor"],
    "organizer@sree-events.example.com": ["u_sree", "Arjun Sree"],
  };
  const seen = new Set();
  for (const [uid, email, name, role, org] of users) {
    if (seen.has(email)) continue;
    seen.add(email);
    const ov = override[email];
    await client.query(
      `INSERT INTO app_users (id, email, name, role, org_id) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (email) DO NOTHING`,
      [ov ? ov[0] : uid, email, ov ? ov[1] : name, role, org]
    );
  }
  // guaranteed door demo account
  await client.query(
    `INSERT INTO app_users (id, email, name, role, org_id) VALUES ($1,$2,$3,'door',$4)
     ON CONFLICT (email) DO NOTHING`,
    ["u_door", "door@maple-lantern.example.com", "Door Staff", "org_maple"]
  );

  // --- events + tiers ---
  const eventRows = []; // { id, title, status, tiers:[{id,price,inventory,maxPerOrder}] }
  let evIdx = 0;
  for (const [org, title, category, venue, address, off, status, capacity] of EVENTS) {
    const eid = evIdx === 0 ? "ev_nye" : evIdx === 3 ? "ev_jazz" : id("ev");
    evIdx++;
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    await client.query(
      `INSERT INTO events (id, org_id, slug, title, description, category, venue, address, event_date, status, capacity, cover_color)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [eid, org, slug, title,
        `${title} — presented by ${ORGS.find((o) => o.id === org).name}. ${category} event at ${venue}.`,
        category, venue, address, iso(off, rand(-4, 6)), status, capacity, pick(COLORS)]
    );
    const tiers = [];
    const templates = TIERS[category] || TIERS.Music;
    let sortOrder = 0;
    for (const [tname, tdesc, price, maxPer] of templates) {
      const tid = id("t");
      const inventory = Math.max(10, Math.round((capacity / templates.length) * (0.5 + Math.random())));
      await client.query(
        `INSERT INTO ticket_tiers (id, event_id, name, description, price_cents, inventory, sold, max_per_order, active, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,0,$7,TRUE,$8)`,
        [tid, eid, tname, tdesc, price, inventory, maxPer, sortOrder++]
      );
      tiers.push({ id: tid, price, inventory, maxPer, sold: 0 });
    }
    eventRows.push({ id: eid, title, org, status, off, tiers });
  }

  // --- orders + items + tickets (only for published events) ---
  let orderCount = 0;
  let ticketCount = 0;
  let checkedIn = 0;
  for (const ev of eventRows) {
    if (ev.status !== "published") continue;
    const past = ev.off < 0;
    // How full each tier gets (capped so high-capacity events don't generate
    // thousands of rows — the whole dataset loads client-side).
    for (const tier of ev.tiers) {
      tier.target = Math.min(42, Math.round(tier.inventory * (0.25 + Math.random() * 0.5)));
    }
    // Build orders until targets are met.
    let guard = 0;
    while (ev.tiers.some((t) => t.sold < t.target) && guard++ < 2000) {
      const buyer = person();
      const orderId = id("o");
      const createdAt = iso(Math.min(ev.off - 1, -1) - rand(0, 40), rand(0, 20));
      const channel = chance(0.12) ? "door" : "online";
      const lines = [];
      // 1–2 tiers per order
      const picks = chance(0.3) ? ev.tiers.slice().sort(() => Math.random() - 0.5).slice(0, 2) : [pick(ev.tiers)];
      for (const t of picks) {
        const remaining = t.target - t.sold;
        if (remaining <= 0) continue;
        const qty = Math.min(remaining, rand(1, Math.min(t.maxPer, 4)));
        if (qty > 0) lines.push({ t, qty });
      }
      if (lines.length === 0) continue;
      const total = lines.reduce((s, l) => s + l.qty * l.t.price, 0);
      await client.query(
        `INSERT INTO orders (id, event_id, org_id, buyer_name, buyer_email, total_cents, status, channel, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,'paid',$7,$8)`,
        [orderId, ev.id, ev.org, buyer, emailOf(buyer, "guests.example.com"), total, channel, createdAt]
      );
      orderCount++;
      for (const { t, qty } of lines) {
        await client.query(`INSERT INTO order_items (id, order_id, tier_id, qty) VALUES ($1,$2,$3,$4)`,
          [id("oi"), orderId, t.id, qty]);
        for (let s = 0; s < qty; s++) {
          const guest = chance(0.5) ? buyer : person();
          // check-in: likely for past events, some for near-future (door tests)
          const useProb = past ? 0.9 : ev.off <= 10 ? 0.35 : 0.08;
          const used = chance(useProb);
          const tkId = id("tk");
          await client.query(
            `INSERT INTO tickets (id, code, order_id, event_id, tier_id, guest_name, status, used_at, used_door)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [tkId, ticketCode(ev.title, ticketCount++), orderId, ev.id, t.id, guest,
              used ? "used" : "valid",
              used ? iso(Math.min(ev.off, 0), rand(-2, 2)) : null,
              used ? pick(["Main Door", "Side Door", "VIP Entrance"]) : null]
          );
          if (used) checkedIn++;
          t.sold++;
        }
      }
    }
    // Persist sold counts.
    for (const t of ev.tiers) {
      await client.query(`UPDATE ticket_tiers SET sold=$1 WHERE id=$2`, [t.sold, t.id]);
    }
  }

  // --- promos ---
  const promoDefs = [
    ["org_sree", "EARLYBIRD", 15, 200],
    ["org_sree", "VIP2027", 25, 40],
    ["org_maple", "LOCALS10", 10, 100],
    ["org_maple", "STUDENT", 20, 150],
    ["org_lumen", "OPENING", 30, 60],
    ["org_velocity", "TEAM5", 5, 300],
  ];
  for (const [org, code, pct, max] of promoDefs) {
    await client.query(
      `INSERT INTO promos (id, org_id, code, percent_off, uses, max_uses, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id("pr"), org, code, pct, rand(0, Math.min(max, 80)), max, chance(0.85)]
    );
  }

  // --- door pins (active orgs) ---
  const pinDefs = [
    ["dp_1", "org_maple", "Main Door", "202700"],
    ["dp_2", "org_maple", "Side Door", "314159"],
    ["dp_3", "org_sree", "Ballroom Entrance", "881000"],
    [id("dp"), "org_sree", "VIP Entrance", "550055"],
    [id("dp"), "org_lumen", "Stage Door", "707070"],
    [id("dp"), "org_velocity", "Arena Gate", "909090"],
  ];
  for (const [pid, org, label, pin] of pinDefs) {
    await client.query(
      `INSERT INTO door_pins (id, org_id, label, pin, active) VALUES ($1,$2,$3,$4,$5)`,
      [pid, org, label, pin, chance(0.9)]
    );
  }

  await upgradeTickets(pool);
  return { orgs: ORGS.length, events: eventRows.length, orders: orderCount, tickets: ticketCount, checkedIn };
}
