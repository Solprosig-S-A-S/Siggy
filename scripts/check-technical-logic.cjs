const assert = require("node:assert/strict");

module.exports = function checkTechnicalLogic({
  apply,
  data,
  admin,
  worker,
  assignment,
  activity,
  now,
  technicalSummary,
  technicalClosureBlockers,
  technicalCalendarChangeIds,
}) {
  const uuid = () => crypto.randomUUID(),
    copy = () => structuredClone(data);
  const cancelled = apply(
    copy(),
    {
      type: "activity",
      item: {
        ...activity,
        status: "cancelled",
        reason: "Retain accepted work",
      },
    },
    admin,
    now,
  );
  assert.throws(
    () =>
      apply(
        cancelled,
        {
          type: "activity",
          item: { ...activity, id: uuid(), plannedHours: 3 },
        },
        admin,
        now,
      ),
    /autorizadas/,
    "Cancellation must not release already accepted order hours",
  );

  const branch = copy(),
    parent = { ...activity, id: uuid(), plannedHours: 4 };
  branch.activities = [parent, { ...activity, parentId: parent.id }];
  const parentCommand = {
    type: "activity",
    item: {
      ...parent,
      status: "cancelled",
      reason: "Cancel entire PDT branch",
    },
  };
  const stoppedParent = apply(branch, parentCommand, admin, now);
  assert.equal(stoppedParent.assignments[0].status, "cancelled");
  assert.ok(
    technicalCalendarChangeIds(stoppedParent, [parentCommand]).has(
      assignment.id,
    ),
    "Cancelling a general PDT activity must cancel its child visit in the calendar transaction",
  );
  assert.deepEqual(
    [
      ...technicalCalendarChangeIds(data, [
        {
          type: "details",
          core: { ...data.core, company: "Corrected company" },
        },
      ]),
    ],
    data.assignments.map((item) => item.id),
    "Project metadata corrections must reach existing calendar visits",
  );
  assert.equal(
    technicalCalendarChangeIds(data, [
      { type: "execution", item: data.executions[0] },
    ]).size,
    0,
    "Reporting execution must not rewrite schedule or operational status",
  );
  const stoppedChild = apply(
    branch,
    {
      type: "activity",
      item: {
        ...activity,
        parentId: parent.id,
        status: "cancelled",
        reason: "Replace remaining scope",
      },
    },
    admin,
    now,
  );
  assert.throws(
    () =>
      apply(
        stoppedChild,
        {
          type: "activity",
          item: {
            ...activity,
            id: uuid(),
            parentId: parent.id,
            plannedHours: 3,
          },
        },
        admin,
        now,
      ),
    /desglose|PDT/,
    "A cancelled PDT child keeps its accepted hours in the parent ceiling",
  );

  const pendingRate = copy();
  pendingRate.assignments[0].hourlyPay = null;
  const priced = apply(
    pendingRate,
    { type: "assignment", item: { ...assignment, hourlyPay: 100 } },
    admin,
    now,
  );
  assert.equal(
    priced.assignments[0].hourlyPay,
    100,
    "A missing agreement can be recorded after acceptance",
  );
  assert.throws(
    () =>
      apply(
        priced,
        { type: "assignment", item: { ...assignment, hourlyPay: 101 } },
        admin,
        now,
      ),
    /tarifa/,
    "An existing agreed rate remains immutable for accepted work",
  );
  pendingRate.assignments[0].status = "cancelled";
  pendingRate.assignments[0].reason = "Remaining work cancelled";
  assert.equal(
    technicalSummary(pendingRate).missingRates,
    1,
    "Retained accepted work must still flag its missing rate",
  );
  assert.ok(
    technicalClosureBlockers(pendingRate).some((message) =>
      message.includes("tarifa"),
    ),
    "Cancellation must not hide unresolved payment terms at closure",
  );

  const versioned = copy(),
    document = {
      id: uuid(),
      activityId: activity.id,
      assignmentId: assignment.id,
      executionId: null,
      type: "visit_record",
      title: "Isolated version",
      period: "2027-01",
      summary: "Actual report",
      results: "Actual results",
      commitments: "",
      attachments: [
        { name: "file.pdf", url: `storage://auditoria-operaciones/${worker.id}/technical/${versioned.core.id}/file.pdf` },
      ],
      templateName: "Provided fixture format",
      officialTemplatePending: false,
      dueDate: "2027-01-31",
      authorId: worker.id,
      status: "approved",
      reviewerId: admin.id,
      reviewNotes: "Accepted",
      version: 1,
    };
  versioned.documents = [document];
  assert.throws(
    () =>
      apply(
        versioned,
        {
          type: "document",
          item: {
            ...document,
            id: uuid(),
            type: "deliverable",
            previousVersionId: document.id,
            status: "draft",
            reviewerId: null,
          },
        },
        worker,
        now,
      ),
    /versión|mismo|misma/,
    "A new document type is not a revision of an unrelated official document",
  );
  const next = apply(
    versioned,
    {
      type: "document",
      item: {
        ...document,
        id: uuid(),
        previousVersionId: document.id,
        status: "draft",
        reviewerId: null,
      },
    },
    worker,
    now,
  );
  assert.equal(
    next.documents[1].version,
    2,
    "A genuine same-scope revision remains available",
  );
  console.log(
    "Logical regressions passed: retained order/PDT hours, missing agreement recovery, closure visibility and document lineage.",
  );
};
