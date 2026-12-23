// Reads the student list out of an Excel workbook.

const COLUMNS = {
    name: 'Name',
    admissionNo: 'AdmissionNo',
    course: 'Course',
    branch: 'Branch',
    dob: 'DOB',
    bloodGroup: 'BloodGroup',
    address: 'Address',
    cell: 'Cell',
    validity: 'Validity',
    photo: 'Photo',
    signature: 'Signature'
};
// Images can be matched by admission number instead.
const OPTIONAL_COLUMNS = ['photo', 'signature'];

const normaliseHeading = text => String(text).toLowerCase().replace(/[\s_.-]/g, '');

function toCardDate(year, month, day) {
    const date = new Date(year, month - 1, day);
    const exists = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    if (!exists || date > new Date()) return null;
    return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

// Typed dates: DD/MM/YYYY, DD/MM/YY or YYYY-MM-DD. Returns null if it isn't a real past date.
function parseTypedDate(text) {
    let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (match) return toCardDate(+match[1], +match[2], +match[3]);

    match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/);
    if (!match) return null;
    let year = +match[3];
    if (match[3].length === 2) {
        // Nobody is born in the future, so 99 means 1999 and 05 means 2005.
        year += year + 2000 > new Date().getFullYear() ? 1900 : 2000;
    }
    return toCardDate(year, +match[2], +match[1]);
}

// A real Excel date is stored as a day count. Its displayed text depends on the
// computer's region (often M/D/YY), so read the count and never the text.
function readBirthDate(cell, date1904) {
    const text = cellText(cell);
    if (!text) return { text: '', issue: 'No date of birth' };

    if (cell.t === 'n') {
        const parts = XLSX.SSF.parse_date_code(cell.v, { date1904 });
        const date = parts && toCardDate(parts.y, parts.m, parts.d);
        return date
            ? { text: date, isExcelDate: true, day: parts.d }
            : { text, issue: `Check date of birth: ${text}` };
    }
    const date = parseTypedDate(text);
    return date ? { text: date } : { text, issue: `Check date of birth: ${text}` };
}

function cellText(cell) {
    return cell ? String(XLSX.utils.format_cell(cell)).trim() : '';
}

// Returns { students, missingColumns, datesMayBeSwapped }.
function readStudents(fileData) {
    const workbook = XLSX.read(fileData, { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet || !sheet['!ref']) return { students: [], missingColumns: [], datesMayBeSwapped: false };

    const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
    const range = XLSX.utils.decode_range(sheet['!ref']);
    const cellAt = (row, column) => sheet[XLSX.utils.encode_cell({ r: row, c: column })];

    // Look for columns in the heading row itself, so blank student cells can't hide one.
    const columnByHeading = {};
    for (let c = range.s.c; c <= range.e.c; c++) {
        const heading = normaliseHeading(cellText(cellAt(range.s.r, c)));
        if (heading && !(heading in columnByHeading)) columnByHeading[heading] = c;
    }
    const columnOf = key => columnByHeading[normaliseHeading(COLUMNS[key])];
    const keys = Object.keys(COLUMNS);
    const missingColumns = keys
        .filter(key => columnOf(key) === undefined && !OPTIONAL_COLUMNS.includes(key))
        .map(key => COLUMNS[key]);
    if (missingColumns.length) return { students: [], missingColumns, datesMayBeSwapped: false };

    const students = [];
    const birthDates = [];
    for (let r = range.s.r + 1; r <= range.e.r; r++) {
        const student = {};
        for (const key of keys) {
            student[key] = columnOf(key) === undefined ? '' : cellText(cellAt(r, columnOf(key)));
        }
        if (!Object.values(student).some(Boolean)) continue;

        const birthDate = readBirthDate(cellAt(r, columnOf('dob')), date1904);
        student.dob = birthDate.text;
        student.issues = birthDate.issue ? [birthDate.issue] : [];
        birthDates.push(birthDate);
        students.push(student);
    }

    // On a US-region computer Excel turns 05/08/2003 into 8 May but leaves 25/08/2003
    // as text. That mix, with no date cell past the 12th, is the sign it happened.
    const excelDates = birthDates.filter(d => d.isExcelDate);
    const datesMayBeSwapped = excelDates.length > 0
        && birthDates.some(d => d.text && !d.isExcelDate)
        && excelDates.every(d => d.day <= 12);

    return { students, missingColumns, datesMayBeSwapped };
}
