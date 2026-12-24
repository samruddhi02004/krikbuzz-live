export interface Batter { id: string; name: string; runs: number; balls: number; fours: number; sixes: number; out: boolean; howOut: string | null }
export interface Bowler { id: string; name: string; balls: number; runs: number; wickets: number; maidens: number; dots: number }
export interface Over { over: number; runs: number; wickets: number; bowler: string; complete: boolean; balls: string[] }
export interface Fall { wicket: number; runs: number; label: string; batter: string }
export interface Extras { wides: number; noballs: number; byes: number; legbyes: number; total: number }
export interface OverRef { game: number; innings: 1 | 2; over: number }
export type Bucket = '0-5' | '6-10' | '11+';

export interface Score {
  runs: number; wickets: number; legalBalls: number; overs: string; runRate: number;
  target: number | null; needed: number | null; ballsLeft: number; requiredRate: number | null;
}
export interface Innings {
  innings: 1 | 2; battingTeam: string; bowlingTeam: string; runs: number; wickets: number; legalBalls: number;
  extras: Extras; target: number | null; striker: string; nonStriker: string; bowler: string;
  batting: Batter[]; bowling: Bowler[]; overs: Over[]; fow: Fall[];
  partnership: { runs: number; balls: number }; freeHit: boolean; complete: boolean;
}
export interface Team { id: string; name: string; short: string }
export interface Squad extends Team { players: { id: string; name: string; role: string }[] }
export interface Result { winner: string | null; text: string }
export interface Summary { game: number; innings: 1 | 2; team: string; headline: string; highlights: string[]; source: 'ai' | 'rules' }

export interface MatchBrief {
  id: string; title: string; venue: string; status: string; simulated: boolean; game: number; lastSeq: number;
  teams: Team[]; innings: 1 | 2; battingTeam: string; scores: (Score & { team: string })[]; result: Result | null; fans: number;
}
export interface Match extends MatchBrief { scorecard: Innings[]; squads: Squad[]; nextOver: OverRef; summaries: Summary[] }
export interface RecentGame {
  matchId: string; title: string; game: number; result: string; winner: string | null; finishedAt: string;
  scores: { team: string; short: string; runs: number; wickets: number; overs: string }[];
}
export interface Ball {
  type: 'ball'; seq: number; matchId: string; game: number; innings: 1 | 2; over: number; ball: number; label: string; battingTeam: string;
  batter: { id: string; name: string }; bowler: { id: string; name: string };
  runs: number; batRuns: number; extras: number; extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null;
  isLegal: boolean; isWicket: boolean; wicket: { kind: string; player: string; howOut: string } | null;
  chip: string; freeHit: boolean; score: Score;
  live: {
    striker: string; nonStriker: string; bowler: string; batting: Batter[]; bowling: Bowler[]; over: Over;
    partnership: { runs: number; balls: number }; extras: Extras; freeHit: boolean; fow: Fall | null;
  };
  overEnded: boolean; inningsEnded: boolean; result: Result | null;
  commentary: string | null; commentarySource: 'ai' | 'rules' | null; nextOver?: OverRef; ts: string;
}
export interface ChatMessage { id: number; userId: string; name: string; text: string; createdAt: string }
export interface BoardRow { rank: number; userId: string; name: string; points: number; correct: number; predictions: number }
export interface Prediction {
  id: number; game: number; innings: 1 | 2; over: number; bucket: Bucket;
  status: 'pending' | 'scored' | 'void'; points: number; actualRuns?: number | null;
}
export interface User { id: string; email: string; name: string; role: 'fan' | 'admin' }
