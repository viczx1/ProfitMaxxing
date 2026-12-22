import { uid } from './uid';

const leg = (routeId) => ({
  id: uid(), routeId, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null,
});

const plan = (code, name, truckCapacity, routeIds) => ({
  code,
  name,
  truckCapacity,
  overrideLoadedMileage: null,
  overrideEmptyMileage: null,
  overrideDieselPrice: null,
  overrideMonthlySalary: null,
  overrideSalaryDivisor: null,
  overrideBonusRate: null,
  haltingRevenue: 0,
  legs: routeIds.map(leg),
});

export function buildSampleWorkbook() {
  const [l1, l2, l3] = Array.from({ length: 3 }, uid);
  const [r1, r2, r3, r4, r5, r6] = Array.from({ length: 6 }, uid);

  return {
    settings: { dieselPrice: 92, monthlySalary: 30000, salaryDivisor: 30, bonusRate: 2 },
    truckTypes: [
      { id: uid(), capacity: 18, loadedMileage: 3.2, emptyMileage: 4.2 },
      { id: uid(), capacity: 21, loadedMileage: 3.0, emptyMileage: 4.0 },
    ],
    points: [
      { id: uid(), name: 'Terminal A', type: 'Loading', note: 'Sample loading terminal' },
      { id: uid(), name: 'Terminal C', type: 'Loading', note: 'Sample loading terminal' },
      { id: uid(), name: 'Terminal D', type: 'Loading', note: 'Sample loading terminal' },
      { id: uid(), name: 'Plant B', type: 'Unloading', note: 'Sample bottling plant' },
      { id: uid(), name: 'Plant E', type: 'Unloading', note: 'Sample bottling plant' },
    ],
    viaNames: ['Direct', 'Via Ring Road'],
    lanes: [
      { id: l1, loadingPoint: 'Terminal A', unloadingPoint: 'Plant B', billingMode: 'one_way_x2', inputKm: 500, ratePerMtKm: 2.5, flatFreight: 0, note: 'Example — one-way ×2' },
      { id: l2, loadingPoint: 'Terminal C', unloadingPoint: 'Plant E', billingMode: 'one_way_x2', inputKm: 450, ratePerMtKm: 2.6, flatFreight: 0, note: 'Example — one-way ×2' },
      { id: l3, loadingPoint: 'Terminal D', unloadingPoint: 'Plant E', billingMode: 'one_way_x2', inputKm: 400, ratePerMtKm: 2.7, flatFreight: 0, note: 'Example — one-way ×2' },
    ],
    routes: [
      { id: r1, movementType: 'Loaded', laneId: l1, fromPoint: 'Terminal A', toPoint: 'Plant B', via: 'Direct', actualKm: 500, tolls: { '18': 5000, '21': 6000 }, miscFwd: 0, miscRev: 0, daysFwd: 2, daysRev: 1.8, bidirectional: true },
      { id: r2, movementType: 'Loaded', laneId: l1, fromPoint: 'Terminal A', toPoint: 'Plant B', via: 'Via Ring Road', actualKm: 530, tolls: { '18': 4200, '21': 5000 }, miscFwd: 0, miscRev: 0, daysFwd: 2.1, daysRev: 1.9, bidirectional: true },
      { id: r3, movementType: 'Empty', laneId: null, fromPoint: 'Plant B', toPoint: 'Terminal C', via: 'Direct', actualKm: 200, tolls: { '18': 1800, '21': 2200 }, miscFwd: 0, miscRev: 0, daysFwd: 1, daysRev: 1, bidirectional: true },
      { id: r4, movementType: 'Empty', laneId: null, fromPoint: 'Plant B', toPoint: 'Terminal D', via: 'Direct', actualKm: 700, tolls: { '18': 6200, '21': 7400 }, miscFwd: 0, miscRev: 0, daysFwd: 2.2, daysRev: 2.2, bidirectional: true },
      { id: r5, movementType: 'Loaded', laneId: l2, fromPoint: 'Terminal C', toPoint: 'Plant E', via: 'Direct', actualKm: 450, tolls: { '18': 4000, '21': 4800 }, miscFwd: 0, miscRev: 0, daysFwd: 1.5, daysRev: 1.4, bidirectional: true },
      { id: r6, movementType: 'Loaded', laneId: l3, fromPoint: 'Terminal D', toPoint: 'Plant E', via: 'Direct', actualKm: 400, tolls: { '18': 3500, '21': 4200 }, miscFwd: 0, miscRev: 0, daysFwd: 1.3, daysRev: 1.2, bidirectional: true },
    ],
    scenarios: {
      A: plan('A', 'Plan A — Direct (18 MT)', 18, [r1, r3, r5]),
      B: plan('B', 'Plan B — Ring Road (18 MT)', 18, [r2, r3, r5]),
      C: plan('C', 'Plan C — Heavy Tanker (21 MT)', 21, [r1, r4, r6]),
    },
  };
}
