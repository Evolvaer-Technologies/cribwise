export const rooms = ["Manchester renters", "Leeds renters", "Guarantor help", "Budget hacks"];
export const topics = ["Deposits", "Guarantors", "51 vs 44 weeks", "Bills included", "Commute times", "Moving dates"];

export type Question = {
  origin: "demo";
  id: number;
  title: string;
  author: string;
  context: string;
  audience: string;
  rooms: string[];
  description: string;
  votes: number;
  answers: number;
  sample?: string;
  topics: string[];
  mine?: boolean;
  photos?: File[];
  liked?: boolean;
  bookmarked?: boolean;
  replies?: string[];
};

export const examples: Question[] = [
  {
    origin: "demo", id: 1, author: "Anonymous", context: "Manchester · 2h", audience: "Everyone", rooms: [],
    title: "Is it worth paying £600 deposit with a 44-week contract?",
    description: "The Mill is £818 cheaper in total, but the deposit worries us. Has anyone been through this?",
    votes: 24, answers: 14, topics: [topics[0], topics[2]],
    sample: "We wrote down what each of us would need on move-in day. That made it easier to compare the two places.",
  },
  {
    origin: "demo", id: 2, author: "Jonas K.", context: "Only visible to Flat 4B · 5h", audience: "My group", rooms: [],
    title: "Does bills included usually mean unlimited broadband?",
    description: "Oak House says bills included, but the small print is vague.",
    votes: 60, answers: 6, topics: [topics[3]],
    sample: "I asked for the broadband speed and any usage limits in writing before our viewing.",
  },
  {
    origin: "demo", id: 3, author: "Anonymous", context: "Final year · Leeds · Yesterday", audience: "Everyone", rooms: [],
    title: "How early is too early to start looking for next year?",
    description: "Everyone says to sign by October. Is that true or just panic?",
    votes: 33, answers: 31, topics: [topics[5]],
    sample: "Our group started with a shortlist in October, then waited until we had all seen the houses.",
  },
  {
    origin: "demo", id: 4, author: "Aisha R.", context: "Second year · Salford · Yesterday", audience: "Rooms",
    rooms: [rooms[0], rooms[1], rooms[3]],
    title: "Anyone lived near Salford Quays? Is the commute really 24 mins?",
    description: "Looking at The Mill and the bus times look optimistic.",
    votes: 69, answers: 9, topics: [topics[4]],
    sample: "My morning bus took longer than the trip home. Try the journey at the time of your first lecture.",
  },
  {
    origin: "demo", id: 5, author: "Alex", context: "Bristol · Yesterday", audience: "Everyone", rooms: [],
    title: "Would you pay more rent for a shorter commute?",
    description: "One flat is a ten-minute walk from work. The other costs £25 less a week but needs two buses.",
    votes: 17, answers: 8, topics: [topics[4]],
    sample: "I added up my weekly fares and tried the bus route at rush hour before deciding.",
  },
];
