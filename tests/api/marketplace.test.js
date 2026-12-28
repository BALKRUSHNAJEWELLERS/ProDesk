import { beforeAll, describe, expect, it } from "vitest";
import { call, makeAdmin, makeListedPro, signUp } from "./helpers";
import { db } from "@/server/db";
import * as slotsRoute from "@/app/api/professionals/[slug]/slots/route";
import * as availability from "@/app/api/professionals/me/availability/route";
import * as profileMe from "@/app/api/professionals/me/route";
import * as appointments from "@/app/api/appointments/route";
import * as appointment from "@/app/api/appointments/[id]/route";
import * as consultations from "@/app/api/consultations/route";
import * as consultation from "@/app/api/consultations/[id]/route";
import * as wsConsultations from "@/app/api/workspace/consultations/route";
import * as wsConsultation from "@/app/api/workspace/consultations/[id]/route";
import * as requests from "@/app/api/service-requests/route";
import * as requestOne from "@/app/api/service-requests/[id]/route";
import * as board from "@/app/api/workspace/service-requests/route";
import * as boardOne from "@/app/api/workspace/service-requests/[id]/route";
import * as offer from "@/app/api/workspace/service-requests/[id]/offer/route";
import * as wsOffers from "@/app/api/workspace/service-offers/route";
import * as tasks from "@/app/api/tasks/route";
import * as notifications from "@/app/api/notifications/route";

const run = describe.skipIf(!process.env.RUN_DB_TESTS);

const EVERY_DAY = {
  consultationMinutes: 30,
  rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMin: 540, endMin: 1080 })),
};
const setHours = (cookie, body = EVERY_DAY) => call(availability.PUT, { method: "PUT", cookie, body });
const getSlots = async (slug, days = 7) =>
  (await call(slotsRoute.GET, { params: { slug }, query: { days: String(days) } })).json.items;
const book = (cookie, slug, extra = {}) =>
  call(consultations.POST, { method: "POST", cookie, body: { professionalSlugs: [slug], ...extra } });
const asClient = (cookie, id, body) =>
  call(consultation.PATCH, { method: "PATCH", cookie, params: { id }, body });
const asPro = (cookie, id, body) =>
  call(wsConsultation.PATCH, { method: "PATCH", cookie, params: { id }, body });

run("availability", () => {
  let admin, pro;
  beforeAll(async () => {
    admin = await makeAdmin();
    pro = await makeListedPro(admin, { name: "Hours Pro" });
  });

  it("publishes open slots from weekly hours and hides busy time", async () => {
    expect(await getSlots(pro.slug)).toEqual([]);
    expect((await setHours(pro.cookie)).status).toBe(200);
    const [first, second] = await getSlots(pro.slug);
    expect(new Date(first.startsAt) - Date.now()).toBeGreaterThan(119 * 60_000);
    const made = await call(appointments.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { title: "Private matter", startsAt: first.startsAt, endsAt: first.endsAt },
    });
    expect(made.status).toBe(201);
    const after = await call(slotsRoute.GET, { params: { slug: pro.slug } });
    expect(after.json.items[0].startsAt).toBe(second.startsAt);
    expect(after.text).not.toContain("Private matter");
  });

  it("rejects overlapping hours, short periods and client accounts", async () => {
    const day = (startMin, endMin) => ({ weekday: 1, startMin, endMin });
    const bad = (rules) => setHours(pro.cookie, { consultationMinutes: 30, rules });
    expect((await bad([day(600, 720), day(700, 800)])).status).toBe(400);
    expect((await bad([day(600, 610)])).status).toBe(400);
    expect((await bad([day(700, 600)])).status).toBe(400);
    const c = await signUp();
    expect((await setHours(c.cookie)).status).toBe(403);
    expect((await call(slotsRoute.GET, { params: { slug: "nobody" } })).status).toBe(404);
  });
});

run("consultation booking", () => {
  let admin, pro, other, client, rival;
  beforeAll(async () => {
    admin = await makeAdmin();
    [pro, other] = [await makeListedPro(admin, { name: "Book Pro" }), await makeListedPro(admin)];
    [client, rival] = [await signUp({ name: "Book Client" }), await signUp()];
    await setHours(pro.cookie);
  });

  it("request a slot, accept it, reschedule with agreement, then complete", async () => {
    const slots = await getSlots(pro.slug);
    const made = await book(client.cookie, pro.slug, { startsAt: slots[3].startsAt, mode: "PHONE" });
    expect(made.status).toBe(201);
    const id = made.json.items[0].id;

    // contact details stay hidden until a booking is agreed
    const list = () => call(wsConsultations.GET, { cookie: pro.cookie });
    expect((await list()).json.items[0].clientUser.email).toBeNull();
    // a second request to the same professional is refused while the first is open
    expect((await book(client.cookie, pro.slug)).status).toBe(409);
    // other people cannot touch it
    expect((await asClient(rival.cookie, id, { action: "CANCEL" })).status).toBe(404);
    expect((await asPro(other.cookie, id, { action: "ACCEPT" })).status).toBe(404);

    const ok = await asPro(pro.cookie, id, { action: "ACCEPT" });
    expect(ok.status).toBe(200);
    const { appointmentId } = ok.json.consultation;
    const appt = () => db().appointment.findUnique({ where: { id: appointmentId } });
    expect((await appt()).startsAt.toISOString()).toBe(slots[3].startsAt);
    expect((await appt()).mode).toBe("PHONE");
    expect((await list()).json.items[0].clientUser.email).toBe(client.email);
    expect((await getSlots(pro.slug)).map((s) => s.startsAt)).not.toContain(slots[3].startsAt);
    expect((await asPro(pro.cookie, id, { action: "ACCEPT" })).status).toBe(409);

    // editing one field leaves the others alone, and the client gets the link
    await call(appointment.PATCH, {
      method: "PATCH",
      cookie: pro.cookie,
      params: { id: appointmentId },
      body: { meetingLink: "https://meet.example.com/abc" },
    });
    expect((await appt()).mode).toBe("PHONE");
    expect((await call(consultations.GET, { cookie: client.cookie })).json.items[0].meetingLink).toBe(
      "https://meet.example.com/abc",
    );

    // client proposes: nothing moves until the professional agrees
    const p = await asClient(client.cookie, id, { action: "PROPOSE_TIME", startsAt: slots[6].startsAt });
    expect(p.status).toBe(200);
    expect((await appt()).startsAt.toISOString()).toBe(slots[3].startsAt);
    expect((await asClient(client.cookie, id, { action: "ACCEPT_TIME" })).status).toBe(409); // not own proposal
    expect((await asPro(pro.cookie, id, { action: "ACCEPT_TIME" })).status).toBe(200);
    expect((await appt()).startsAt.toISOString()).toBe(slots[6].startsAt);

    // professional proposes, client declines: the agreed time stays
    await asPro(pro.cookie, id, { action: "PROPOSE_TIME", startsAt: slots[8].startsAt, note: "Clash" });
    expect((await asClient(client.cookie, id, { action: "DECLINE_TIME" })).status).toBe(200);
    expect((await appt()).startsAt.toISOString()).toBe(slots[6].startsAt);

    // the calendar screen cannot move a client's booking behind their back
    const direct = await call(appointment.PATCH, {
      method: "PATCH",
      cookie: pro.cookie,
      params: { id: appointmentId },
      body: { startsAt: slots[9].startsAt, endsAt: slots[9].endsAt },
    });
    expect(direct.json.error.code).toBe("needs_client_agreement");

    // cannot be completed before it starts
    expect((await asPro(pro.cookie, id, { action: "COMPLETE" })).status).toBe(409);
    const past = { startsAt: new Date(Date.now() - 3600_000), endsAt: new Date(Date.now() - 1800_000) };
    await db().appointment.update({ where: { id: appointmentId }, data: past });
    await db().consultationRequest.update({ where: { id }, data: past });
    expect((await asClient(client.cookie, id, { action: "CANCEL" })).status).toBe(409);
    expect((await asPro(pro.cookie, id, { action: "COMPLETE" })).json.consultation.status).toBe("COMPLETED");
    expect((await appt()).status).toBe("COMPLETED");
  });

  it("only open slots can be requested", async () => {
    const [slot] = await getSlots(pro.slug);
    const off = new Date(+new Date(slot.startsAt) + 7 * 60_000).toISOString();
    expect((await book(rival.cookie, pro.slug, { startsAt: off })).json.error.code).toBe("slot_taken");
    expect((await book(rival.cookie, pro.slug, { startsAt: "2020-01-01T04:30:00Z" })).status).toBe(409);
  });

  it("two clients accepted for the same slot: exactly one wins, even at the same moment", async () => {
    const slot = (await getSlots(pro.slug)).at(-1);
    const [a, b] = [await signUp(), await signUp()];
    const ids = [];
    for (const c of [a, b])
      ids.push((await book(c.cookie, pro.slug, { startsAt: slot.startsAt })).json.items[0].id);
    const res = await Promise.all(ids.map((id) => asPro(pro.cookie, id, { action: "ACCEPT" })));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    const count = await db().appointment.count({
      where: { assigneeId: pro.userId, status: "SCHEDULED", startsAt: new Date(slot.startsAt) },
    });
    expect(count).toBe(1);
    // the losing request is still pending, and can be settled with another time
    const lost = ids[res.findIndex((r) => r.status === 409)];
    const loser = [a, b][res.findIndex((r) => r.status === 409)];
    const free = (await getSlots(pro.slug)).at(-1);
    expect((await asPro(pro.cookie, lost, { action: "PROPOSE_TIME", startsAt: free.startsAt })).status).toBe(
      200,
    );
    const agreed = await asClient(loser.cookie, lost, { action: "ACCEPT_TIME" });
    expect(agreed.json.consultation).toMatchObject({ status: "ACCEPTED", startsAt: free.startsAt });
  });

  it("decline carries a reason; cancelling frees the slot", async () => {
    const c = await signUp();
    const first = (await book(c.cookie, pro.slug)).json.items[0].id;
    await asPro(pro.cookie, first, { action: "DECLINE", note: "Outside my practice area" });
    const mine = (await call(consultations.GET, { cookie: c.cookie })).json.items[0];
    expect(mine).toMatchObject({ status: "DECLINED", responseNote: "Outside my practice area" });

    const slot = (await getSlots(pro.slug))[0];
    const id = (await book(c.cookie, pro.slug, { startsAt: slot.startsAt })).json.items[0].id;
    await asPro(pro.cookie, id, { action: "ACCEPT" });
    expect((await getSlots(pro.slug)).map((s) => s.startsAt)).not.toContain(slot.startsAt);
    expect((await asClient(c.cookie, id, { action: "CANCEL" })).status).toBe(200);
    expect((await getSlots(pro.slug)).map((s) => s.startsAt)).toContain(slot.startsAt);
  });

  it("cancelling from the calendar updates the consultation the client sees", async () => {
    const c = await signUp();
    const slot = (await getSlots(pro.slug))[1];
    const id = (await book(c.cookie, pro.slug, { startsAt: slot.startsAt })).json.items[0].id;
    const { appointmentId } = (await asPro(pro.cookie, id, { action: "ACCEPT" })).json.consultation;
    await call(appointment.PATCH, {
      method: "PATCH",
      cookie: pro.cookie,
      params: { id: appointmentId },
      body: { status: "CANCELLED" },
    });
    expect((await call(consultations.GET, { cookie: c.cookie })).json.items[0].status).toBe("CANCELLED");
  });

  it("refuses requests while the professional is not accepting clients", async () => {
    const accept = (acceptingClients) =>
      call(profileMe.PATCH, { method: "PATCH", cookie: other.cookie, body: { acceptingClients } });
    await accept(false);
    expect((await book(rival.cookie, other.slug)).json.error.code).toBe("not_accepting");
    await accept(true);
    expect((await book(rival.cookie, other.slug)).status).toBe(201);
  });
});

run("service requests", () => {
  let admin, tax, tax2, ca, client, stranger;
  const need = {
    title: "Reply to a tax notice",
    description: "I received a notice for last year and need help preparing the reply.",
    profession: "TAX_CONSULTANT",
    budgetMax: 5000,
  };
  const post = (cookie, body = need) => call(requests.POST, { method: "POST", cookie, body });
  const respond = (cookie, id, body = { message: "I can prepare this reply for you", fee: 3000 }) =>
    call(offer.PUT, { method: "PUT", cookie, params: { id }, body });
  const act = (cookie, id, body) => call(requestOne.PATCH, { method: "PATCH", cookie, params: { id }, body });

  beforeAll(async () => {
    admin = await makeAdmin();
    tax = await makeListedPro(admin, { accountType: "TAX_CONSULTANT", name: "Tax One" });
    tax2 = await makeListedPro(admin, { accountType: "TAX_CONSULTANT", name: "Tax Two" });
    ca = await makeListedPro(admin);
    client = await signUp({ name: "Needy Client" });
    stranger = await signUp();
  });

  it("post, respond, choose, work, complete", async () => {
    const id = (await post(client.cookie)).json.request.id;
    const seen = await call(board.GET, { cookie: tax.cookie });
    expect(seen.json.items.some((r) => r.id === id)).toBe(true);
    expect(seen.text).not.toContain("Needy Client"); // identity hidden on the board
    expect(seen.text).not.toContain(client.email);
    expect((await call(board.GET, { cookie: ca.cookie })).json.items.some((r) => r.id === id)).toBe(false);
    expect((await respond(ca.cookie, id)).status).toBe(404); // wrong profession

    expect((await respond(tax.cookie, id)).status).toBe(200);
    expect((await respond(tax2.cookie, id, { message: "Happy to take this on" })).status).toBe(200);
    expect(
      (await respond(tax.cookie, id, { message: "Revised: includes the hearing", fee: 3500 })).status,
    ).toBe(200);
    expect((await call(wsOffers.GET, { cookie: tax.cookie })).text).not.toContain(client.email);

    const mine = (await call(requests.GET, { cookie: client.cookie })).json.items[0];
    expect(mine.offers.map((o) => [o.professional.name, o.fee])).toEqual([
      ["Tax One", 3500],
      ["Tax Two", null],
    ]);
    const choice = { action: "CHOOSE", offerId: mine.offers[0].id };
    expect((await act(stranger.cookie, id, choice)).status).toBe(404);
    const chosen = await act(client.cookie, id, choice);
    expect(chosen.json.request.status).toBe("IN_PROGRESS");
    expect(chosen.json.request.offers.map((o) => o.status)).toEqual(["CHOSEN", "NOT_CHOSEN"]);
    expect((await act(client.cookie, id, { ...choice, offerId: mine.offers[1].id })).status).toBe(409);

    const won = (await call(wsOffers.GET, { cookie: tax.cookie })).json.items[0];
    expect(won.client.email).toBe(client.email);
    expect((await call(wsOffers.GET, { cookie: tax2.cookie })).json.items[0].client).toBeNull();
    const work = (await call(tasks.GET, { cookie: tax.cookie })).json.items;
    expect(work.find((t) => t.title === need.title).clientRecordId).toBe(won.clientRecordId);

    const finish = (cookie) =>
      call(boardOne.PATCH, { method: "PATCH", cookie, params: { id }, body: { action: "COMPLETE" } });
    expect((await finish(tax2.cookie)).status).toBe(404);
    expect((await finish(tax.cookie)).json.request.status).toBe("COMPLETED");
    const told = (await call(notifications.GET, { cookie: client.cookie })).json.items;
    expect(told.some((n) => n.type === "service_request.complete")).toBe(true);
  });

  it("choosing two responses at once leaves one chosen", async () => {
    const id = (await post(client.cookie)).json.request.id;
    await respond(tax.cookie, id);
    await respond(tax2.cookie, id);
    const { offers } = (await call(requests.GET, { cookie: client.cookie })).json.items.find(
      (r) => r.id === id,
    );
    const res = await Promise.all(
      offers.map((o) => act(client.cookie, id, { action: "CHOOSE", offerId: o.id })),
    );
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("withdraw and cancel", async () => {
    const id = (await post(client.cookie)).json.request.id;
    await respond(tax.cookie, id);
    const drop = () => call(offer.DELETE, { method: "DELETE", cookie: tax.cookie, params: { id } });
    expect((await drop()).status).toBe(200);
    expect((await drop()).status).toBe(404);
    const mine = (await call(requests.GET, { cookie: client.cookie })).json.items.find((r) => r.id === id);
    expect(mine.offers).toEqual([]);
    expect((await act(client.cookie, id, { action: "CANCEL" })).json.request.status).toBe("CANCELLED");
    expect((await respond(tax.cookie, id)).status).toBe(409);
    expect((await respond(tax2.cookie, id)).status).toBe(404); // closed requests are invisible to others
  });

  it("advocates and lawyers are outside the board; unverified professionals cannot respond", async () => {
    for (const profession of ["ADVOCATE", "LAWYER"])
      expect((await post(client.cookie, { ...need, profession })).status).toBe(400);
    const lawyer = await makeListedPro(admin, { accountType: "LAWYER" });
    expect((await call(board.GET, { cookie: lawyer.cookie })).json.eligible).toBe(false);
    const id = (await post(client.cookie)).json.request.id;
    expect((await respond(lawyer.cookie, id)).status).toBe(403);
    const fresh = await signUp({ accountType: "TAX_CONSULTANT" });
    expect((await call(board.GET, { cookie: fresh.cookie })).json).toMatchObject({
      eligible: false,
      items: [],
    });
    expect((await respond(fresh.cookie, id)).status).toBe(403);
    expect((await post(tax.cookie)).status).toBe(403); // professionals cannot post
  });

  it("the new professions can register", async () => {
    for (const accountType of ["BUSINESS_CONSULTANT", "FINANCIAL_ADVISOR"])
      expect((await signUp({ accountType })).userId).toBeTruthy();
  });
});
