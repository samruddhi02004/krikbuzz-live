import type { Role, Team } from './cricket.ts';

/** Every player is invented, so no simulated figure can be mistaken for a real person's record. */
function team(id: string, name: string, short: string, squad: [string, Role][]): Team {
  return { id, name, short, players: squad.map(([n, role], k) => ({ id: `${id}-${k + 1}`, name: n, role })) };
}

const MUM = team('mum', 'Mumbai Mariners', 'MUM', [
  ['Aarav Kadam', 'bat'], ['Neel Pathare', 'bat'], ['Vihaan Sardesai', 'bat'], ['Rudra Bhosale', 'bat'],
  ['Kabir Naik', 'keep'], ['Ishaan Torne', 'all'], ['Parth Gokhale', 'all'], ['Sahil Mhatre', 'bowl'],
  ['Omkar Rane', 'bowl'], ['Yash Dalvi', 'bowl'], ['Tejas Kolte', 'bowl'],
]);
const CHE = team('che', 'Chennai Chargers', 'CHE', [
  ['Arvind Raghavan', 'bat'], ['Karthik Selvan', 'bat'], ['Naveen Iyer', 'bat'], ['Surya Prakasam', 'bat'],
  ['Dinesh Murugan', 'keep'], ['Ashwath Balaji', 'all'], ['Pranav Sundaram', 'all'], ['Vignesh Anand', 'bowl'],
  ['Hari Venkatesan', 'bowl'], ['Gokul Natarajan', 'bowl'], ['Manoj Thangavel', 'bowl'],
]);
const BLR = team('blr', 'Bengaluru Blazers', 'BLR', [
  ['Rohan Hegde', 'bat'], ['Aditya Shenoy', 'bat'], ['Manish Gowda', 'bat'], ['Nikhil Bhat', 'bat'],
  ['Varun Kamath', 'keep'], ['Chetan Rao', 'all'], ['Darshan Poojary', 'all'], ['Sumanth Reddy', 'bowl'],
  ['Akash Nayak', 'bowl'], ['Pavan Kulal', 'bowl'], ['Girish Patil', 'bowl'],
]);
const DEL = team('del', 'Delhi Dynamos', 'DEL', [
  ['Arjun Malhotra', 'bat'], ['Kunal Sehrawat', 'bat'], ['Dhruv Bhatia', 'bat'], ['Raghav Chauhan', 'bat'],
  ['Mohit Tanwar', 'keep'], ['Sameer Khanna', 'all'], ['Lakshay Dabas', 'all'], ['Imran Qureshi', 'bowl'],
  ['Vikas Solanki', 'bowl'], ['Harsh Vardhan', 'bowl'], ['Gurpreet Sandhu', 'bowl'],
]);

export const FIXTURES = [
  { id: 'demo', title: 'Harbour Cup', venue: 'Marine Oval, Mumbai', teams: [MUM, CHE] as [Team, Team] },
  { id: 'capital', title: 'Capital Trophy', venue: 'Ridge Ground, Delhi', teams: [DEL, BLR] as [Team, Team] },
];
