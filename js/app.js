const $ = id => document.getElementById(id);

const PLACEHOLDERS = {
    photo: 'https://placehold.co/80x100/e0e0e0/000?text=Photo',
    signature: 'https://placehold.co/80x40/ffffff/000?text=Sign',
    noPhoto: 'https://placehold.co/80x100/e0e0e0/000?text=No+Photo',
    noSignature: 'https://placehold.co/80x40/ffffff/000?text=No+Sign'
};

// --- Cards ---

function createCard() {
    return $('cardTemplate').content.firstElementChild.cloneNode(true);
}

function fillCard(card, values) {
    card.querySelectorAll('[data-field]').forEach(el => { el.innerText = values[el.dataset.field]; });
    card.querySelectorAll('[data-image]').forEach(el => {
        const src = values[el.dataset.image];
        if (el.getAttribute('src') !== src) el.src = src;
    });
    return card;
}

// Draws a full-size copy, so previews can be any size without affecting the download.
async function renderCard(card) {
    const copy = card.cloneNode(true);
    $('exportStage').replaceChildren(copy);
    try {
        await document.fonts.ready;
        await Promise.all([...copy.querySelectorAll('img')].map(img => img.decode().catch(() => {})));
        return await html2canvas(copy, {
            scale: 3,
            useCORS: true,
            ignoreElements: el => ['singleView', 'bulkView', 'viewer'].includes(el.id)
        });
    } finally {
        $('exportStage').replaceChildren();
    }
}

function saveFile(href, filename) {
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
}

function cardFilename(student) {
    const base = [student.name, student.admissionNo].filter(Boolean).join('_') || 'ID_Card';
    return base.replace(/[\\/:*?"<>|\n]+/g, '-');
}

async function downloadCard(card, student, button, status) {
    button.disabled = true;
    status.innerText = 'Preparing the card...';
    try {
        const canvas = await renderCard(card);
        saveFile(canvas.toDataURL('image/png'), `${cardFilename(student)}.png`);
        status.innerText = 'Card downloaded.';
    } catch (err) {
        console.error(err);
        status.innerText = 'The card could not be downloaded. Check your connection and try again.';
    } finally {
        button.disabled = false;
    }
}

function readImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

// --- Switching between the two views ---

function showView() {
    const bulk = location.hash === '#bulk';
    $('singleView').hidden = bulk;
    $('bulkView').hidden = !bulk;
    document.querySelectorAll('.modes a').forEach(link => {
        if ((link.hash === '#bulk') === bulk) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
}
window.addEventListener('hashchange', showView);

// --- File pickers ---

function showChosenFiles(input) {
    const zone = input.closest('[data-drop]');
    const note = zone.querySelector('.drop-note');
    const count = input.files.length;
    zone.classList.toggle('is-filled', count > 0);
    note.innerText = count === 0 ? note.dataset.note : count === 1 ? input.files[0].name : `${count} files chosen`;
}

document.querySelectorAll('[data-drop]').forEach(zone => {
    const input = zone.querySelector('input');
    input.addEventListener('change', () => showChosenFiles(input));
    zone.addEventListener('dragover', event => {
        event.preventDefault();
        zone.classList.add('is-over');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
    zone.addEventListener('drop', event => {
        event.preventDefault();
        zone.classList.remove('is-over');
        const wantsImages = input.accept === 'image/*';
        const files = [...event.dataTransfer.files]
            .filter(file => wantsImages ? file.type.startsWith('image/') : /\.xlsx$/i.test(file.name))
            .slice(0, input.multiple ? undefined : 1);
        if (!files.length) {
            zone.querySelector('.drop-note').innerText = wantsImages ? 'That is not an image file' : 'That is not an .xlsx file';
            return;
        }
        const transfer = new DataTransfer();
        files.forEach(file => transfer.items.add(file));
        input.files = transfer.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
    });
});

// --- Single card ---

const singleCard = createCard();
const singleImages = { photo: null, signature: null };
$('singleCard').append(singleCard);

function updateSingleCard() {
    const value = id => $(id).value;
    const [year, month, day] = value('dob').split('-');
    fillCard(singleCard, {
        name: value('name') || 'Your Name',
        admissionNo: value('admissionNo') || 'Admission No.',
        course: value('course') || 'Course',
        branch: value('branch') || 'Branch',
        dob: day ? `${day}/${month}/${year}` : 'DD/MM/YYYY',
        bloodGroup: value('bloodGroup') || 'O+',
        address: value('address') || 'Your Address',
        cell: value('cell') || 'Your Cell',
        validity: value('validity') || 'Expiry Date',
        photo: singleImages.photo || PLACEHOLDERS.photo,
        signature: singleImages.signature || PLACEHOLDERS.signature
    });
}

function connectSingleImage(inputId, key) {
    const input = $(inputId);
    const thumb = input.closest('[data-drop]').querySelector('img');
    input.addEventListener('change', async () => {
        const file = input.files[0];
        const image = file ? await readImage(file) : null;
        if (input.files[0] !== file) return;
        singleImages[key] = image;
        thumb.hidden = !image;
        if (image) thumb.src = image;
        updateSingleCard();
    });
}
connectSingleImage('photoUpload', 'photo');
connectSingleImage('studentSignUpload', 'signature');

$('idForm').addEventListener('input', updateSingleCard);
$('idForm').addEventListener('submit', event => event.preventDefault());
$('idForm').addEventListener('reset', () => {
    // The fields are emptied just after this event.
    setTimeout(() => {
        ['photoUpload', 'studentSignUpload'].forEach(id => $(id).dispatchEvent(new Event('change')));
        updateSingleCard();
        $('singleStatus').innerText = '';
        $('name').focus();
    });
});
$('downloadSingle').addEventListener('click', () => downloadCard(
    singleCard,
    { name: $('name').value.trim(), admissionNo: $('admissionNo').value.trim() },
    $('downloadSingle'),
    $('singleStatus')
));

// --- Bulk cards ---

let batch = []; // [{ student, card, issues }]

function addNotice(title, text, isError = false) {
    const notice = document.createElement('div');
    notice.className = `notice${isError ? ' is-error' : ''}`;
    const strong = document.createElement('strong');
    strong.innerText = title;
    notice.append(strong, ` ${text}`);
    $('bulkNotices').append(notice);
}

const withoutExtension = name => name.replace(/\.[^.]+$/, '');

async function readImageSet(input) {
    return Promise.all([...input.files].map(async file => ({
        filename: file.name,
        key: file.name.trim().toLowerCase(),
        src: await readImage(file),
        used: false
    })));
}

// The sheet's file name comes first; the admission number is the fallback.
function findImage(images, sheetName, admissionNo) {
    const wanted = sheetName.toLowerCase();
    const number = admissionNo.toLowerCase();
    const found = (wanted && (images.find(i => i.key === wanted) || images.find(i => withoutExtension(i.key) === wanted)))
        || (number && images.find(i => withoutExtension(i.key) === number));
    if (!found) return null;
    found.used = true;
    return found.src;
}

function reportUnusedImages(images, kind) {
    const unused = images.filter(i => !i.used).map(i => i.filename);
    if (!unused.length) return;
    const shown = unused.slice(0, 5).join(', ') + (unused.length > 5 ? ` and ${unused.length - 5} more` : '');
    addNotice(`${unused.length} ${kind}${unused.length === 1 ? '' : 's'} did not match a student:`, shown);
}

function buildBatch(students, photos, signatures) {
    const timesUsed = {};
    students.forEach(s => {
        const number = s.admissionNo.toLowerCase();
        timesUsed[number] = (timesUsed[number] || 0) + 1;
    });

    return students.map(student => {
        const issues = [...student.issues];
        const photo = findImage(photos, student.photo, student.admissionNo);
        const signature = findImage(signatures, student.signature, student.admissionNo);
        if (!photo) issues.push('No photo');
        if (!signature) issues.push('No signature');
        if (student.admissionNo && timesUsed[student.admissionNo.toLowerCase()] > 1) issues.push('Admission number used twice');
        const blank = ['name', 'admissionNo', 'course', 'branch', 'bloodGroup', 'address', 'cell', 'validity']
            .filter(key => !student[key])
            .map(key => COLUMNS[key]);
        if (blank.length) issues.push(`Blank: ${blank.join(', ')}`);

        const card = fillCard(createCard(), {
            ...student,
            dob: student.dob || 'DD/MM/YYYY',
            bloodGroup: student.bloodGroup || 'N/A',
            photo: photo || PLACEHOLDERS.noPhoto,
            signature: signature || PLACEHOLDERS.noSignature
        });
        return { student, card, issues };
    });
}

function showBatch() {
    $('wall').replaceChildren(...batch.map((entry, index) => {
        const item = document.createElement('div');
        item.className = 'wall-item';

        const holder = document.createElement('div');
        holder.className = 'wall-card';
        holder.setAttribute('aria-hidden', 'true');
        holder.append(entry.card);

        const label = entry.student.name || entry.student.admissionNo || `Card ${index + 1}`;
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'wall-open';
        open.setAttribute('aria-label', `Open card for ${label}`);
        open.addEventListener('click', () => openViewer(index));

        const line = (className, text) => {
            const p = document.createElement('p');
            p.className = className;
            p.innerText = text;
            return p;
        };
        item.append(holder, open, line('wall-name', label), line('wall-no', entry.student.admissionNo));
        entry.issueLine = line('wall-issue', '');
        entry.item = item;
        item.append(entry.issueLine);
        return item;
    }));

    $('results').hidden = false;

    // Only a card on the page can be measured. Its layout is fixed, so long text needs shortening.
    batch.forEach(entry => {
        if (entry.card.scrollHeight > entry.card.clientHeight) entry.issues.push('Text runs past the edge of the card');
        entry.item.classList.toggle('has-issue', entry.issues.length > 0);
        entry.issueLine.innerText = entry.issues.join('. ');
    });

    const issueCount = batch.filter(entry => entry.issues.length).length;
    $('resultsTitle').innerText = `${batch.length} card${batch.length === 1 ? '' : 's'} ready`
        + (issueCount ? `, ${issueCount} to check` : '');
    $('issueFilter').hidden = issueCount === 0;
    $('issueFilter').querySelector('span').innerText = 'Show only cards to check';
    $('onlyIssues').checked = false;
    $('wall').classList.remove('only-issues');
    $('bulkStatus').innerText = '';
    $('resultsTitle').focus({ preventScroll: true });
    $('results').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

$('bulkForm').addEventListener('submit', async event => {
    event.preventDefault();
    $('bulkNotices').replaceChildren();
    $('results').hidden = true;
    batch = [];

    const excelFile = $('excelUpload').files[0];
    if (!excelFile) {
        addNotice('No Excel file yet.', 'Choose the student list in step 1.', true);
        return;
    }

    $('createCards').disabled = true;
    try {
        let sheet;
        try {
            sheet = readStudents(new Uint8Array(await excelFile.arrayBuffer()));
        } catch (err) {
            console.error(err);
            addNotice('This Excel file could not be read.', 'Open it in Excel, save it again as .xlsx, then choose it here.', true);
            return;
        }
        if (sheet.missingColumns.length) {
            addNotice('These columns are missing from the first row:', sheet.missingColumns.join(', '), true);
            return;
        }
        if (!sheet.students.length) {
            addNotice('No students found.', 'Add one student per row under the headings on the first sheet.', true);
            return;
        }

        const photos = await readImageSet($('batchPhotoUpload'));
        const signatures = await readImageSet($('batchSignUpload'));
        batch = buildBatch(sheet.students, photos, signatures);
        if (sheet.datesMayBeSwapped) {
            addNotice('Check the dates of birth.', 'Some DOB cells are Excel dates and some are text. Excel may have swapped the day and month before the file was saved. To avoid this, format the DOB column as Text before typing.');
        }
        reportUnusedImages(photos, 'photo');
        reportUnusedImages(signatures, 'signature');
        showBatch();
    } catch (err) {
        console.error(err);
        addNotice('The cards could not be created.', 'One of the images could not be read. Choose the files again and retry.', true);
    } finally {
        $('createCards').disabled = false;
    }
});

$('onlyIssues').addEventListener('change', event => $('wall').classList.toggle('only-issues', event.target.checked));

$('sampleSheet').addEventListener('click', () => {
    const sheet = XLSX.utils.aoa_to_sheet([
        Object.values(COLUMNS),
        ['Student Name', '24001F0001', 'M.C.A', 'C.S.E', '25/08/2003', 'O+', 'House no, street, town, PIN', '9000000000', 'June 2026', 'photo1.jpg', 'sign1.png']
    ]);
    sheet['!cols'] = Object.values(COLUMNS).map(() => ({ wch: 16 }));
    // Text cells stop Excel from rewriting dates typed over the sample or below it.
    const dobColumn = Object.keys(COLUMNS).indexOf('dob');
    for (let r = 1; r <= 500; r++) {
        const address = XLSX.utils.encode_cell({ r, c: dobColumn });
        sheet[address] = { ...(sheet[address] || { t: 's', v: '' }), z: '@' };
    }
    sheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 500, c: Object.keys(COLUMNS).length - 1 } });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Students');
    XLSX.writeFile(workbook, 'Student_List_Sample.xlsx');
});

// --- Downloads for the whole batch ---

// Hands each card's canvas to addCard, then calls save. One bad card doesn't stop the rest.
async function exportBatch(addCard, save) {
    const buttons = [$('downloadPdf'), $('downloadZip'), $('createCards')];
    const status = $('bulkStatus');
    const progress = $('exportProgress');
    const entries = batch;
    const failed = [];

    buttons.forEach(button => { button.disabled = true; });
    progress.hidden = false;
    progress.max = entries.length;
    progress.value = 0;
    try {
        for (const [index, entry] of entries.entries()) {
            status.innerText = `Preparing card ${index + 1} of ${entries.length}...`;
            try {
                addCard(await renderCard(entry.card), entry.student);
            } catch (err) {
                console.error(err);
                failed.push(entry.student.name || entry.student.admissionNo || `card ${index + 1}`);
            }
            progress.value = index + 1;
        }
        if (failed.length === entries.length) throw new Error('No card could be prepared');
        status.innerText = 'Saving the file...';
        await save();
        status.innerText = failed.length
            ? `Downloaded without ${failed.length} card${failed.length === 1 ? '' : 's'} that failed: ${failed.join(', ')}.`
            : `Downloaded ${entries.length} card${entries.length === 1 ? '' : 's'}.`;
    } catch (err) {
        console.error(err);
        status.innerText = 'The download failed. Check your connection and try again.';
    } finally {
        buttons.forEach(button => { button.disabled = false; });
        progress.hidden = true;
    }
}

$('downloadZip').addEventListener('click', () => {
    const zip = new JSZip();
    exportBatch((canvas, student) => {
        const base = cardFilename(student);
        let filename = `${base}.png`;
        for (let n = 2; zip.file(filename); n++) filename = `${base}_${n}.png`;
        zip.file(filename, canvas.toDataURL('image/png').split(';base64,')[1], { base64: true });
    }, async () => {
        const url = URL.createObjectURL(await zip.generateAsync({ type: 'blob' }));
        saveFile(url, 'All_ID_Cards.zip');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    });
});

$('downloadPdf').addEventListener('click', () => {
    const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const cardWidth = 55, cardHeight = 86, margin = 10, gap = 5;
    let x = margin, y = margin;

    exportBatch(canvas => {
        if (x + cardWidth > pdf.internal.pageSize.getWidth()) {
            x = margin;
            y += cardHeight + gap;
        }
        if (y + cardHeight > pdf.internal.pageSize.getHeight()) {
            pdf.addPage();
            x = margin;
            y = margin;
        }
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', x, y, cardWidth, cardHeight);
        x += cardWidth + gap;
    }, () => pdf.save('ID_Cards_Sheet.pdf', { returnPromise: true }));
});

// --- Full-size viewer ---

let viewing = 0;

function viewable() {
    const all = batch.map((_, index) => index);
    return $('onlyIssues').checked ? all.filter(index => batch[index].issues.length) : all;
}

function openViewer(index) {
    viewing = index;
    const { student, card, issues } = batch[index];
    const order = viewable();
    const position = order.indexOf(index);
    $('viewerTitle').innerText = `Card ${position + 1} of ${order.length}`;
    $('viewerCard').replaceChildren(card.cloneNode(true));
    $('viewerIssues').innerText = issues.join('. ');
    $('viewerPrev').disabled = position === 0;
    $('viewerNext').disabled = position === order.length - 1;
    $('viewerDownload').onclick = () => downloadCard(card, student, $('viewerDownload'), $('viewerIssues'));
    if (!$('viewer').open) $('viewer').showModal();
}

function stepViewer(step) {
    const order = viewable();
    const next = order[order.indexOf(viewing) + step];
    if (next !== undefined) openViewer(next);
}
$('viewerPrev').addEventListener('click', () => stepViewer(-1));
$('viewerNext').addEventListener('click', () => stepViewer(1));
$('viewerClose').addEventListener('click', () => $('viewer').close());
$('viewer').addEventListener('click', event => { if (event.target === $('viewer')) $('viewer').close(); });
$('viewer').addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') stepViewer(-1);
    if (event.key === 'ArrowRight') stepViewer(1);
});

updateSingleCard();
showView();
