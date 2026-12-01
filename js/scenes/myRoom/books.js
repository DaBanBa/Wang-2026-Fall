const testBody = Array(300).fill('test').join(' ');

const makeSections = () => [1, 2, 3, 4].map(n => ({
   title: `test${n}`,
   text: testBody,
}));

export const books = [
   {
      title: 'The Gift of the Magi',
      short: 'MAGI',
      author: 'O. Henry',
      color: [0.55, 0.16, 0.14],
      cover: true,
      sections: makeSections(),
   },
   {
      title: 'test test',
      short: 'test test',
      author: '',
      color: [0.62, 0.62, 0.64],
      sections: makeSections(),
   },
];

const wrap = (text, width, lines) => {
   for (const paragraph of text.split('\n\n')) {
      const words = paragraph.split(/\s+/).filter(Boolean);
      let line = '';
      for (const word of words) {
         const next = line ? line + ' ' + word : word;
         if (next.length > width && line) {
            lines.push(line);
            line = word;
         } else line = next;
      }
      if (line) lines.push(line);
      lines.push('');
   }
};

export function bookView(book) {
   if (book._view) return book._view;
   const lines = [book.title, book.author || '', ''];
   const sections = [];
   for (const section of book.sections) {
      sections.push({ title: section.title, line: lines.length });
      lines.push(section.title);
      lines.push('');
      wrap(section.text, 42, lines);
   }
   book._view = { lines, sections };
   return book._view;
}
