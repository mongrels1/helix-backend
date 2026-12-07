import { fillOptionsFromPdfText, keyFromText, normalizeQuestions, questionsFromPdfText } from './worksheet-logic';
import { salvageQuestions } from './worksheet-prompt';

// Text exactly as pdf.js extracts it from the real teacher key PDF.
const KEY_TEXT = "T E A C H E R   K E Y   ·   G R A D E   7   U N I T   3   ·   7 . P A R . 4 . 3  Proportional or Not? Homework   A–D VERSION · KEY  TEACHER ONLY. DO NOT UPLOAD THIS PAGE WITH THE STUDENT ASSIGNMENT.  Key to paste in EdKairos (15 questions, 4 options each):  C   D   C   D   A   D   B   C   A   B   C   A   B   B   D  Q   KEY   CORRECT ANSWER   WHAT EACH WRONG LET TER USUALLY MEANS  1   C   $10.40   A   $1.04: decimal in the wrong place ·   B   $8.00: used the 10-card amount ·   D   $13.80: added 13 + 0.80  2   D   c = 0.80n   A   added the price instead of multiplying ·   B   used the number of cards as the multiplier ·   C   switched cost and cards  3   C   $14.50   A   $5.50: fee plus one mile only ·   B   $10.50: forgot the $4 fee ·   D   $38.50: multiplied the fee by 7 too  4   D   Not prop.: 0 miles costs $4   A   same rate each mile, missed the starting fee ·   B   forgot the $4 fee in the zero test ·   C   thinks the first mile costs only the fee  5   A   Graph 1   B   picked the proportional graph ·   C   picked the internet graph ·   D   didn’t link the fee to starting above 0  6   D   Graph 2: straight, through (0, 0)   A   straight but not through (0, 0) ·   B   through (0, 0) but not straight ·   C   thinks steepest = proportional  7   B   $10   A   $5: counted extra GB, forgot $2 each ·   C   $12: counted 6 extra GB (off by one) ·   D  $20: charged all 10 GB, ignored the free 5  8   C   Not prop.: $0 doubled is not $10   A   same price per extra GB, missed the free part ·   B   thinks $0   →   $10 is doubling ·   D  right verdict, wrong reason (5 GB is $0)  9   A   7 inches   B   subtracted 2 ·   C   added 2 ·   D   multiplied by 2 instead of dividing  10   B   c = 3.50g   A   used the first gallons number ·   C   used the first cost ·   D   added the difference 7 − 2  11   C   $19   A   $11: price of one ticket ·   B   $16: forgot the fee ·   D   $22: doubled the fee too  12   A   Not prop.: $19 is not double $11   B   misread the fee as per ticket ·   C   thinks 2 tickets cost double ·   D   forgot the $3 fee  13   B   y = 4x and y = ½x   A   missed the fraction multiplier ½ ·   C   missed the “+ 1” ·   D   thinks every equation counts  14   B   10½ pints   A   9: stopped at 15 pints of red ·   C   15½: subtracted 2 (adding, not scaling) ·   D   29 ⅙ : flipped the ratio  15   D   Prop.: $0 for 0 miles, $1.50 each mile  A   thinks charging per mile breaks it ·   B   reused the first taxi’s price ·   C   carried over the old $4 fee  S C O R I N G  1 point per question, out of 15. No penalty for wrong answers, so tell students to answer every question. A student guessing on every question averages about 4 out of 15, so read a score of 5 or below as “not yet,” not partial understanding.  Work lines (not scored):   gas column 3.50, 3.50 · paint table 1½, 10½ · new taxi $10.50 and $0.  Adapted from GaDOE Grade 7 Unit 3 “Classifying Proportion and Non-proportion Situations” and MARS, Shell Center (CC BY-NC-SA 4.0)   Redan Middle School · Teacher key\n";

// Text exactly as pdf.js extracts it from the real Proportional_or_Not_Homework_AD.pdf.
const PDF_TEXT = "H O M E W O R K   ·   F R O N T   ·   G R A D E   7   U N I T   3   ·   7 . P A R . 4 . 3  Proportional or Not? Homework   A–D VERSION  Name   Date   Period  F O R E V E RY P R O B L E M  1   Read it two times.  2   Underline the numbers and units.  3   Look for the word   plus   or a starting fee.  4   Work it out, then choose A, B, C or D.  4 T E S T S F O R P R O P O R T I O N A L  1. Same multiplier   every time  2. Zero test:   0   →   0  3. Double test:   double one, the other doubles  4. Graph test:   straight line through (0, 0) If one test fails, it is   not   proportional.  15 questions.   Choose one answer for each question in EdKairos. Use scrap paper to work it out.  Practice   R E I N F O R C E   T O D A Y ’ S   L E S S O N  E L L I E · C A R D S  Greeting cards cost $0.80 each. Ellie buys 13 cards. Let   n  = the number of cards. Let   c   = the cost in dollars.  1   How much do 13 cards cost?  A   $1.04   B   $8.00   C   $10.40   D   $13.80  2   Which equation shows Ellie’s cost?  A   c   =   n   + 0.80   B   c   = 13 n  C   n   = 0.80 c   D   c   = 0.80 n  C H E R I E · TA X I  The taxi charges $4   plus   $1.50 per mile. Cherie rides 7 miles.  3   How much does the 7-mile ride cost?  A   $5.50   B   $10.50   C   $14.50   D   $38.50  4   Is the taxi cost proportional? Why?  A   Proportional: each mile adds the same $1.50  B   Proportional: a 0-mile ride costs $0  C   Not proportional: 1 mile costs $4  D   Not proportional: a 0-mile ride costs $4  G R A P H T E S T  0  Graph 1  0  Graph 2  0  Graph 3  5   Which graph shows Cherie’s taxi ($4 plus $1.50 per mile)?  A   Graph 1   B   Graph 2   C   Graph 3   D   None of these  6   Which graph is proportional? Why?  A   Graph 1: it is a straight line   B   Graph 3: it starts at (0, 0)  C   Graph 3: it is the steepest line   D   Graph 2: it is a straight line through (0, 0)  I N T E R N E T  The first 5 GB each month are free. Each extra GB costs $2.  7   How much does 10 GB cost?  A   $5   B   $10   C   $12   D   $20  8   Use the double test: 5 GB   →   10 GB. Is it proportional?  A   Proportional: each extra GB costs the same $2  B   Proportional: double the GB, double the cost  C   Not proportional: $0 doubled is not $10  D   Not proportional: the cost is never $0  D E X T E R · S C A L E D R AW I N G  1 inch on Dexter’s drawing = 2 feet in his room. The room is 10 feet wide and 14 feet long.  Width on drawing: 10 ÷ 2 = 5 inches  9   How long is the room on the drawing?  A   7 inches   B   12 inches  C   16 inches   D   28 inches  Adapted from GaDOE Grade 7 Unit 3 “Classifying Proportion and Non-proportion Situations” and MARS, Shell Center (CC BY-NC-SA 4.0)   Redan Middle School · Side 1 of 2\nH O M E W O R K   ·   B A C K  Practice   T A B L E S   A N D   E Q U A T I O N S  G A S  Let   g   = the number of gallons. Let   c   = the cost in dollars. Use the same multiplier test.  Gallons ( g )   Cost ( c )   Cost ÷ gallons  2   $7   7 ÷ 2 = 3.50 4   $14 6   $21  10   Which equation fits the table?  A   c   = 2 g   B   c   = 3.50 g  C   c   = 7 g   D   c   =   g   + 5  M O V I E T I C K E T S  Each ticket costs $8,   plus   a $3 fee for the whole order.  1 ticket: 8 + 3 = $11  11   How much do 2 tickets cost?  A   $11   B   $16   C   $19   D   $22  12   Use the double test. Is it proportional?  A   Not proportional: 2 tickets cost $19, not double $11  B   Not proportional: the $3 fee is charged for each ticket  C   Proportional: 2 tickets cost twice as much as 1  D   Proportional: 2 tickets cost $16, which is double $8  E Q U AT I O N S  A proportional equation looks like   y   =   k   ·   x , with nothing added. Let   x   = how many. Let   y   = the total.  y   = 4 x   y   =   x   + 4   y   = 4 x   + 1   y   =   1 2   x  13   Which equations are proportional?  A   y   = 4 x   only   B   y   = 4 x   and   y   =   1 2   x  C   y   = 4 x   and   y   = 4 x   + 1   D   All four  Challenge   E X T E N D   T H E   L E S S O N  O R H A N ’ S PA I N T, H A R D E R N U M B E R S  Orhan uses 3 pints of blue for every 5 pints of red. He has 17   1 2   pints of red.  Red (pints)   5   10   15   2   1 2   17   1 2  Blue (pints)   3   6   9  Hint: 2   1  2   is half of 5, so blue is half of 3. Then 15 + 2   1  2   = 17   1  2   .  14   How much blue does Orhan need?  A   9 pints   B   10   1 2   pints   C   15   1 2   pints   D   29   1 6   pints  M A K E I T P R O P O R T I O N A L  A new taxi company has   no   $4 starting fee. It only charges $1.50 per mile.  7 miles: 7 × 1.50 = $______   Zero test: 0 miles costs $______  15   Is the new taxi proportional? Why?  A   Not proportional: it still charges for every mile   B   Proportional: 7 miles costs $14.50  C   Not proportional: 0 miles still costs $4   D   Proportional: 0 miles costs $0, and every mile costs $1.50  Talk at home:   Ask someone, “What do we buy that costs the same for each one?” Their answer:  Adapted from GaDOE Grade 7 Unit 3 “Classifying Proportion and Non-proportion Situations” and MARS, Shell Center (CC BY-NC-SA 4.0)   Redan Middle School · Side 2 of 2\n";
const STEMS = ['How much do 13 cards cost?', 'Which equation shows Ellie’s cost?', 'How much does the 7-mile ride cost?', 'Is the taxi cost proportional? Why?', 'Which graph shows Cherie’s taxi ($4 plus $1.50 per mile)?', 'Which graph is proportional? Why?', 'How much does 10 GB cost?', 'Use the double test: 5 GB → 10 GB. Is it proportional?', 'How long is the room on the drawing?', 'Which equation fits the table?', 'How much do 2 tickets cost?', 'Use the double test. Is it proportional?', 'Which equations are proportional?', 'How much blue does Orhan need?', 'Is the new taxi proportional? Why?'];
const blank = () => normalizeQuestions(STEMS.map((stem) => ({ stem, options: { A: '', B: '', C: '', D: '' } })));

describe('fillOptionsFromPdfText (real homework PDF text)', () => {
  it('fills every question that the AI left blank, in order', () => {
    const qs = blank();
    expect(fillOptionsFromPdfText(qs, PDF_TEXT)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(qs[0].options).toEqual({ A: '$1.04', B: '$8.00', C: '$10.40', D: '$13.80' });
    expect(qs[1].options).toEqual({ A: 'c = n + 0.80', B: 'c = 13n', C: 'n = 0.80c', D: 'c = 0.80n' });
    expect(qs[3].options.D).toBe('Not proportional: a 0-mile ride costs $4');
    expect(qs[8].options).toEqual({ A: '7 inches', B: '12 inches', C: '16 inches', D: '28 inches' });
    expect(qs[9].options).toEqual({ A: 'c = 2g', B: 'c = 3.50g', C: 'c = 7g', D: 'c = g + 5' });
    expect(qs[11].options.A).toBe('Not proportional: 2 tickets cost $19, not double $11');
    expect(qs[11].options.D).toBe('Proportional: 2 tickets cost $16, which is double $8');
    expect(qs[12].options).toEqual({ A: 'y = 4x only', B: 'y = 4x and y = 1/2x', C: 'y = 4x and y = 4x + 1', D: 'All four' });
    expect(qs[13].options).toEqual({ A: '9 pints', B: '10 1/2 pints', C: '15 1/2 pints', D: '29 1/6 pints' });
    expect(qs[14].options.D).toBe('Proportional: 0 miles costs $0, and every mile costs $1.50');
  });
  it('still finds the choices when the AI words the question differently', () => {
    const qs = normalizeQuestions(STEMS.map((stem, i) => ({ stem: i === 9 ? 'Let g = gallons. Which equation matches?' : i === 13 ? '14. Orhan: how much blue?' : stem, options: { A: 'x', B: 'y', C: 'z', D: 'w' } })));
    qs[9].options = { A: '', B: '', C: '', D: '' };
    qs[13].options = { A: '', B: '', C: '', D: '' };
    expect(fillOptionsFromPdfText(qs, PDF_TEXT)).toEqual([10, 14]);
    expect(qs[9].options.B).toBe('c = 3.50g');
    expect(qs[13].options.D).toBe('29 1/6 pints');
  });
  it('works when the text has single line breaks and no-break spaces', () => {
    const qs = blank();
    expect(fillOptionsFromPdfText(qs, PDF_TEXT.replace(/  10   /, '\n10\u00a0\u00a0 '))).toContain(10);
    expect(qs[9].options.A).toBe('c = 2g');
  });
  it('never touches choices the AI already gave', () => {
    const qs = blank();
    qs[0].options = { A: 'w', B: 'x', C: 'y', D: 'z' };
    expect(fillOptionsFromPdfText(qs, PDF_TEXT)).not.toContain(1);
    expect(qs[0].options.A).toBe('w');
  });
  it('does nothing without a text layer or without four lettered choices', () => {
    expect(fillOptionsFromPdfText(blank(), '')).toEqual([]);
    const qs = normalizeQuestions([{ stem: 'Is it proportional?', options: {} }]);
    expect(fillOptionsFromPdfText(qs, '  1   Is it proportional?   Circle:  Proportional  /  Not proportional  ')).toEqual([]);
  });
  it('reads options however the AI shapes them', () => {
    const [a, b, c] = normalizeQuestions([
      { stem: 's', options: ['$1', '$2', '$3', '$4'] },
      { stem: 's', options: { a: 'A) $1', b: 'B. $2', c: '$3', d: 4 } },
      { stem: 's', options: [{ letter: 'A', text: 'one' }, { letter: 'B', text: 'two' }, { letter: 'C', text: 'three' }, { letter: 'D', text: 'four' }] },
    ]);
    expect(a.options).toEqual({ A: '$1', B: '$2', C: '$3', D: '$4' });
    expect(b.options).toEqual({ A: '$1', B: '$2', C: '$3', D: '4' });
    expect(c.options.C).toBe('three');
  });

  it('reads all 15 questions straight from the PDF text when the AI reply is unusable', () => {
    const qs = questionsFromPdfText(PDF_TEXT);
    expect(qs).toHaveLength(15);
    expect(qs.map((q) => q.stem)).toEqual(STEMS.map((s) => s.replace('5 GB → 10 GB', '5 GB → 10 GB')));
    expect(qs[9].options).toEqual({ A: 'c = 2g', B: 'c = 3.50g', C: 'c = 7g', D: 'c = g + 5' });
    expect(questionsFromPdfText('')).toEqual([]);
  });
  it('reads the key from the teacher key PDF', () => {
    expect(keyFromText(KEY_TEXT, 15).join(' ')).toBe('C D C D A D B C A B C A B B D');
    expect(keyFromText('no key here A–D version', 15)).toEqual([]);
  });
  it('keeps every complete question from a reply that was cut off', () => {
    const reply = '```json\n{"questions":[{"stem":"one","options":{"A":"a","B":"b","C":"c","D":"{d}"}},{"stem":"two \\"q\\"","options":{}},{"stem":"thr';
    const got = salvageQuestions(reply);
    expect(got.map((q) => q.stem)).toEqual(['one', 'two "q"']);
    expect(got[0].options.D).toBe('{d}');
  });
});


// 6 Dec 2026: John's Unit 3 homework, text exactly as pdf.js extracts it. "6." and "A." were not
// recognised, so a question the AI left blank stayed blank ("Question 6: option A, B, C, D are empty").
const MONDAY = "Homework for Monday: Scale Drawings and Actual Lengths  Name   Date   Version 3 · Grade 7 Unit 3 · 7.PAR.4.6  Goal:   I can use a scale to find actual lengths.  Word   Meaning   Example   Not an example Similar triangles  Same shape. Matching angles are equal, and matching sides have equal ratios. 3-4-5 and 6-8-10 (every side × 2) 3-4-5 and 5-6-7 (every side + 2)  Scale drawing  A drawing with the same shape as the real object. All lengths change by the same factor. A floor plan of a house   A photo stretched only sideways  Scale   Compares a drawing length to the actual length.   1 in : 10 ft   “10 ft” by itself  Scale factor   The number you   multiply   every length by.   5 cm → 15 cm is × 3   5 cm → 15 cm is “+ 10”  Model: Triangles ABC and DEF are similar. Find x.  4 cm 3 cm  A   B C  x 6 cm  D   E F  Understand:   3 cm matches 6 cm. 4 cm matches x.  Plan:   Find the scale factor: 6 ÷ 3 =   2 .  Solve:   Multiply the matching side: x = 4 × 2 =   8 cm .  Check:   3 ÷ 4 = 0.75 and 6 ÷ 8 = 0.75. The ratios match.   ✓  Watch out:   3 + 3 = 6, but do not add 3 to the 4. Similar figures grow by   multiplying .  Directions:   Show your work in each box. Mark A, B, C or D on your answer sheet.  1. Number sense  A pond’s water level changes by −1.5 inches each hour. What is the total change after 8 hours?  A.   12 inches   B.   −9.5 inches  C.   −12 inches   D.   6.5 inches  2. Expressions  One side of a drawing is (4x + 5) cm. Every length is multiplied by 3. Which expression equals  3(4x + 5) ?  A.   12x + 15   B.   12x + 5  C.   7x + 8   D.   27x  3. Equations  Solve:   5x + 6 = 46  Hint: Undo the + 6 first. Then undo the × 5.  A.   x = 10.4   B.   x = 35  C.   x = 40   D.   x = 8  4. Inequalities  Which solution and graph match   2x + 5 ≤ 11 ?  A.  x < 3  1   2   3   4   5  B.  x ≤ 3  1   2   3   4   5  C.  x ≥ 3  1   2   3   4   5  D.  x > 3  1   2   3   4   5\nHomework for Monday, page 2   Stuck? Go back to the Model on page 1.  5. Your turn: similar triangles  The small triangle has base 5 cm and height 3 cm. The large one has base x and height 9 cm. They are similar. Find x.  5 cm 3 cm x 9 cm  Scale factor: 9 ÷ 3 =  A.   5.4 cm   B.   11 cm  C.   14 cm   D.   15 cm  6. Scale table  A garden plan uses the scale   1 cm : 5 m . What number is missing?  Drawing (cm)   2   4   ?  Actual (m)   10   20   35  A.   8   B.   30  C.   7   D.   175  7. Read a garden plan  The garden is 10 by 6 squares. The pond is 4 by 3 squares. Scale:   1 square : 2 ft . What is the actual size of the   pond ?  Garden Garden  Pond Pond  A.   4 ft by 3 ft   B.   8 ft by 6 ft  C.   6 ft by 5 ft   D.   20 ft by 12 ft  8. Work backward  A real path is 30 ft long. The scale is   1 in : 4 ft . Let d = the drawing length in inches. Which equation and solution are correct?  A.   4d = 30; d = 7.5 in  B.   4d = 30; d = 26 in  C.   d ÷ 4 = 30; d = 120 in  D.   d + 4 = 30; d = 26 in  9. Find the mistake  A triangle has sides of 3 cm and 5 cm. It is enlarged so the 3 cm side becomes 12 cm. Mia says, “3 + 9 = 12, so the 5 cm side becomes 5 + 9 = 14 cm.” Which is true?  A.   She is correct: 14 cm.  B.   She should add 4: 5 + 4 = 9 cm.  C.   She should multiply: 5 × 4 = 20 cm.  D.   She should multiply: 5 × 9 = 45 cm.  10. Put it all together  A garden is 5 in by 3 in on a plan. The scale is  1 in : 4 ft . A fence goes all the way around the real garden. Fence costs $3 per foot, plus $20 for delivery. You have $220. Is that enough?  A.   Yes. It costs $116, so $104 is left.  B.   Yes. It costs $212, so $8 is left.  C.   Yes. It costs $192, so $28 is left.  D.   No. It costs $740.\n";
const THURSDAY = "Homework for Thursday: Graphing and Comparing Unit Rates  Name   Date   Version 3 · Grade 7 Unit 3 · 7.PAR.4.8  Goal:   I can read slope as a unit rate and compare two rates.  Word   Meaning   Example   Not an example Similar triangles  Same shape. Matching angles are equal, and matching sides have equal ratios. 3-4-5 and 6-8-10 (every side × 2) 3-4-5 and 5-6-7 (every side + 2)  Proportional relationship  y ÷ x is always the same. The graph is a line through (0, 0).   y = 3x   y = 3x + 5  Unit rate   The amount for   1 .   4 gallons per minute   12 gallons in 3 minutes  Slope as a unit rate  On a proportional graph, the slope m is the unit rate: y = mx. Up 12, right 3: m = 12 ÷ 3 = 4 Up 12, right 3: m = 3 ÷ 12  Model: The graph shows water filling a tank. Use similar triangles to find the unit rate.  4 4   4 4  8 8  (2, 4) (2, 4)  (6, 12) (6, 12)  0   1   2   3   4   5   6   7 2 4 6 8 10 12 14  Minutes  Gallons  Understand:   x is minutes. y is gallons. I need gallons for 1 minute.  Plan:   The triangles are similar, so vertical ÷ horizontal is the same for both.  Solve:   Small: 4 ÷ 2 = 2. Large: 8 ÷ 4 = 2. The slope is 2, so the rate is   2 gallons per minute . Equation:   y = 2x .  Check:   y = 2(6) = 12. The graph shows (6, 12).   ✓  Watch out:   Read the numbers on each axis. Do not just count squares. Here, one square up is   2   gallons.  Directions:   Show your work in each box. Mark A, B, C or D on your answer sheet.  1. Number sense  The water in a tank changes by −   2 3   gallon in   1 6  minute. What is the change per minute?  A.   −4 gallons   B.   4 gallons  C.   −   1 9   gallon   D.   −   1 4   gallon  2. Expressions  A tank starts with 20 gallons. In x minutes, one hose adds 2x gallons and another adds 3x gallons. Simplify:   2x + 20 + 3x A.   25x   B.   6x + 20  C.   5x + 20   D.   5x 2   + 20  3. Equations  After how many minutes, x, does the tank hold 65 gallons? Solve:   5x + 20 = 65 A.   x = 17   B.   x = 9  C.   x = 40   D.   x = 45  4. Inequalities  The tank holds at most 120 gallons. Which solution and graph match   5x + 20 ≤ 120 ?  A.  x < 20  0   10   20   30   40  B.  x ≥ 20  0   10   20   30   40  C.  x > 20  0   10   20   30   40  D.  x ≤ 20  0   10   20   30   40\nHomework for Thursday, page 2   Stuck? Go back to the Model on page 1.  5. Your turn: slope as a unit rate  A bike trip graph goes through (0, 0), (1, 10) and (3, 30). x is hours and y is miles. What is the unit rate?  (1, 10) (1, 10)  (3, 30) (3, 30)  0   1   2   3   4 10 20 30 40  Hours  Miles   Small triangle: ÷   = Large triangle: ÷   =  A.   0.1 mile per hour   B.   10 miles per hour  C.   2 miles per hour   D.   30 miles per hour  6. Graph it  A drip hose uses 3 liters each hour. Complete the table and graph it. Which point is on the graph?  Hours (x) Liters (y) 0 2 4   0   1   2   3   4   5   6 3 6 9 12 15 18  Hours  Liters  A.   (4, 12)   B.   (12, 4)   C.   (4, 7)   D.   (3, 1)  7. Compare: equation and table Red hose:   y = 6x   Blue hose: Minutes (x)   2   4   5  Gallons (y)   16   32   40 In both, x is minutes and y is gallons. Which hose is faster, and by how much?  A.   Red, by 2 gallons per minute  B.   Blue, by 10 gallons per minute  C.   They are the same.  D.   Blue, by 2 gallons per minute  8. Compare: graph and words  The   south pump   moves 15 gallons in 3 minutes. The   north pump   graph goes through (1, 4) and (3, 12). Which is faster, and by how much?  (1, 4) (1, 4)  (3, 12) (3, 12)  0   1   2   3   4   5 4 8 12 16  Minutes  Gallons  A.   North, by 1 gal/min   B.   South, by 3 gal/min  C.   South, by 1 gal/min   D.   They are the same.  9. Find the mistake  A hose fills 40 gallons in 8 minutes. Lena says, “8 ÷ 40 = 0.2, so the rate is 0.2 gallon per minute.” Which is true?  A.   She should divide: 40 ÷ 8 = 5 gal/min.  B.   She is correct: 0.2 gal/min.  C.   She should subtract: 40 − 8 = 32 gal/min.  D.   She should multiply: 40 × 8 = 320 gal/min.  10. Put it all together  A rectangular wading pool is 4 in by 3 in on a plan. Scale:   1 in : 3 ft . It needs 5 gallons of water for each square foot. A hose fills 10 gallons per minute. Will the pool be full in 60 minutes or less?  A.   Yes. It takes 6 minutes.  B.   Yes. It takes 18 minutes.  C.   No. It takes 108 minutes.  D.   Yes. It takes 54 minutes.\n";
const ten = () => normalizeQuestions(Array.from({ length: 10 }, () => ({ stem: '', options: {} })));
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe('choices printed as "A." under questions numbered "6." (real homework, 6 Dec)', () => {
  it('fills every question, with its own choices', () => {
    const m = ten();
    expect(fillOptionsFromPdfText(m, MONDAY)).toEqual(ALL);
    expect(m[5].options).toEqual({ A: '8', B: '30', C: '7', D: '175' });
    expect(m[7].options.A).toBe('4d = 30; d = 7.5 in');
    expect(m[9].options).toEqual({ A: 'Yes. It costs $116, so $104 is left.', B: 'Yes. It costs $212, so $8 is left.', C: 'Yes. It costs $192, so $28 is left.', D: 'No. It costs $740.' });
    const t = ten();
    expect(fillOptionsFromPdfText(t, THURSDAY)).toEqual(ALL);
    expect(t[6].options.D).toBe('Blue, by 2 gallons per minute');
  });
  it('leaves number-line tick labels out of the choices, and stops at the end of the page', () => {
    const m = ten();
    fillOptionsFromPdfText(m, MONDAY);
    expect(m[3].options).toEqual({ A: 'x < 3', B: 'x ≤ 3', C: 'x ≥ 3', D: 'x > 3' });
    const q = ten().slice(0, 1);
    fillOptionsFromPdfText(q, '1. Solve.  A. 2  B. 3  C. 4  D. 5\nHomework for Monday, page 2   Stuck? Go back.');
    expect(q[0].options.D).toBe('5');
  });
  it('reads A) and (A) too', () => {
    for (const text of ['1) Add.  A) 2 cm  B) 3 cm  C) 4 cm  D) 5 cm', '1. Add.  (A) 2 cm  (B) 3 cm  (C) 4 cm  (D) 5 cm']) {
      const q = ten().slice(0, 1);
      fillOptionsFromPdfText(q, text);
      expect(q[0].options).toEqual({ A: '2 cm', B: '3 cm', C: '4 cm', D: '5 cm' });
    }
  });
  it('never gives a question another question’s choices: a loose "2" in a table is not question 2', () => {
    const text = '1   First   A   1a   B   1b   C   1c   D   1d  2   Second has no printed choices.  3   Third   A   3a   B   3b   C   3c   D   3d  4   Table:   x   2   4   y   6   8   A   4a   B   4b   C   4c   D   4d';
    const qs = ten().slice(0, 4);
    fillOptionsFromPdfText(qs, text);
    expect(qs[0].options.A).toBe('1a');
    expect(qs[1].options.A).not.toBe('4a');
    expect(qs[3].options.A).toBe('4a');
  });
});
