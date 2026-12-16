-- Shared definitions only. Amounts and reporting policies belong to each business.
CREATE TABLE report_templates (
    framework TEXT NOT NULL,
    statement TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position > 0),
    title TEXT NOT NULL,
    period_label TEXT NOT NULL,
    PRIMARY KEY(framework, statement),
    UNIQUE(framework, position)
) STRICT;

CREATE TABLE report_columns (
    framework TEXT NOT NULL,
    statement TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position > 0),
    label TEXT NOT NULL,
    PRIMARY KEY(framework, statement, position),
    FOREIGN KEY(framework, statement) REFERENCES report_templates(framework, statement)
) STRICT;

CREATE TABLE report_lines (
    framework TEXT NOT NULL,
    statement TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position > 0),
    line_code TEXT NOT NULL,
    label TEXT NOT NULL,
    note_refs TEXT,
    formula_code TEXT REFERENCES reporting_formulas(code),
    PRIMARY KEY(framework, line_code),
    UNIQUE(framework, statement, position),
    FOREIGN KEY(framework, statement) REFERENCES report_templates(framework, statement)
) STRICT;

INSERT INTO report_templates VALUES
    ('NFRS_SME_2017', 'financial_position', 1, 'Statement of financial position', 'As at'),
    ('NFRS_SME_2017', 'profit_or_loss', 2, 'Income statement', 'Year ended'),
    ('NFRS_SME_2017', 'comprehensive_income', 3, 'Statement of comprehensive income', 'Year ended'),
    ('NFRS_SME_2017', 'changes_in_equity', 4, 'Statement of changes in equity', 'Year ended'),
    ('NFRS_SME_2017', 'cash_flows', 5, 'Statement of cash flows (indirect method)', 'Year ended'),
    ('NFRS_SME_2017', 'notes', 6, 'Notes to the financial statements', 'Year ended');

INSERT INTO report_columns VALUES
    ('NFRS_SME_2017', 'financial_position', 1, 'ID'),
    ('NFRS_SME_2017', 'financial_position', 2, 'Particulars'),
    ('NFRS_SME_2017', 'financial_position', 3, 'Note'),
    ('NFRS_SME_2017', 'financial_position', 4, 'Current FY'),
    ('NFRS_SME_2017', 'financial_position', 5, 'Prior FY'),
    ('NFRS_SME_2017', 'profit_or_loss', 1, 'ID'),
    ('NFRS_SME_2017', 'profit_or_loss', 2, 'Particulars'),
    ('NFRS_SME_2017', 'profit_or_loss', 3, 'Note'),
    ('NFRS_SME_2017', 'profit_or_loss', 4, 'Current FY'),
    ('NFRS_SME_2017', 'profit_or_loss', 5, 'Prior FY'),
    ('NFRS_SME_2017', 'comprehensive_income', 1, 'ID'),
    ('NFRS_SME_2017', 'comprehensive_income', 2, 'Particulars'),
    ('NFRS_SME_2017', 'comprehensive_income', 3, 'Note'),
    ('NFRS_SME_2017', 'comprehensive_income', 4, 'Current FY'),
    ('NFRS_SME_2017', 'comprehensive_income', 5, 'Prior FY'),
    ('NFRS_SME_2017', 'changes_in_equity', 1, 'ID'),
    ('NFRS_SME_2017', 'changes_in_equity', 2, 'Particulars'),
    ('NFRS_SME_2017', 'changes_in_equity', 3, 'Note'),
    ('NFRS_SME_2017', 'changes_in_equity', 4, 'Capital'),
    ('NFRS_SME_2017', 'changes_in_equity', 5, 'Reserves'),
    ('NFRS_SME_2017', 'changes_in_equity', 6, 'Retained earnings'),
    ('NFRS_SME_2017', 'changes_in_equity', 7, 'Total'),
    ('NFRS_SME_2017', 'cash_flows', 1, 'ID'),
    ('NFRS_SME_2017', 'cash_flows', 2, 'Particulars'),
    ('NFRS_SME_2017', 'cash_flows', 3, 'Note'),
    ('NFRS_SME_2017', 'cash_flows', 4, 'Current FY'),
    ('NFRS_SME_2017', 'cash_flows', 5, 'Prior FY'),
    ('NFRS_SME_2017', 'notes', 1, 'ID'),
    ('NFRS_SME_2017', 'notes', 2, 'Particulars'),
    ('NFRS_SME_2017', 'notes', 3, 'Note'),
    ('NFRS_SME_2017', 'notes', 4, 'Current FY'),
    ('NFRS_SME_2017', 'notes', 5, 'Prior FY'),
    ('NFRS_SME_2017', 'notes', 6, 'Explanation');

INSERT INTO reporting_formulas VALUES
    ('NFRS_SME_2017.S01', 'NFRS for SMEs 2017 §23 · Net merchandise sales (I01)', 'Recognised goods revenue excluding VAT − returns − discounts not already deducted', 'reference'),
    ('NFRS_SME_2017.S02', 'NFRS for SMEs 2017 §13 · Stock issue cost (I02)', 'Pre-issue stock cost × quantity issued ÷ units available', 'sales'),
    ('NFRS_SME_2017.S03', 'NFRS for SMEs 2017 §13 · Estimated net selling amount', 'Expected selling price − costs to complete − costs to sell', 'reference'),
    ('NFRS_SME_2017.S04', 'NFRS for SMEs 2017 §13, 27 · Closing inventory (P05)', 'Sum of lower of cost and S03 for each assessed item', 'reference'),
    ('NFRS_SME_2017.S05', 'NFRS for SMEs 2017 §13, 27 · Additional write-down', 'Max(0, current carrying value − S03) per assessed item', 'reference'),
    ('NFRS_SME_2017.S06', 'NFRS for SMEs 2017 §17 · Straight-line depreciation', 'Max(0, opening carrying value − residual value) ÷ remaining useful periods for an available asset', 'reference'),
    ('NFRS_SME_2017.S07', 'NFRS for SMEs 2017 §18 · Straight-line amortisation', 'Depreciable amount ÷ useful periods assuming uniform consumption and unchanged estimates', 'reference'),
    ('NFRS_SME_2017.S08', 'NFRS for SMEs 2017 §11 · Trade receivables (P06)', 'Gross receivables − recognised impairment allowance', 'reference'),
    ('NFRS_SME_2017.S09', 'NFRS for SMEs 2017 §29 · Tax expense (I12)', 'Current tax expense + deferred tax expense allocated to profit or loss', 'reference'),
    ('NFRS_SME_2017.S10', 'NFRS for SMEs 2017 §7 · Working capital (F05)', 'Increase in operating liabilities − increase in noncash operating assets, excluding movements adjusted elsewhere', 'reference'),
    ('NFRS_SME_2017.S11', 'NFRS for SMEs 2017 §6 · Equity row total', 'Capital + reserves + retained earnings for that row', 'reference'),
    ('NFRS_SME_2017.V01', 'NFRS for SMEs 2017 §4 · Balance check', 'P10 − P24', 'reference'),
    ('NFRS_SME_2017.V02', 'NFRS for SMEs 2017 §6 · Equity check', 'E09 total − P14', 'reference'),
    ('NFRS_SME_2017.V03', 'NFRS for SMEs 2017 §7 · Cash check', 'F21 − P08', 'reference'),
    ('NFRS_SME_2017.V04', 'NFRS for SMEs 2017 §6 · Transfers check', 'E08 total', 'reference'),
    ('NFRS_SME_2017.V05', 'NFRS for SMEs 2017 §5, 6 · Comprehensive income check', 'C04 − E04 total − E05 total', 'reference'),
    ('NFRS_SME_2017.P04', 'NFRS for SMEs 2017 §4 · Total non-current assets', 'P01 + P02 + P03', 'reference'),
    ('NFRS_SME_2017.P09', 'NFRS for SMEs 2017 §4 · Total current assets', 'P05 + P06 + P07 + P08', 'reference'),
    ('NFRS_SME_2017.P10', 'NFRS for SMEs 2017 §4 · Total assets', 'P04 + P09', 'reference'),
    ('NFRS_SME_2017.P14', 'NFRS for SMEs 2017 §4 · Total equity', 'P11 + P12 + P13', 'reference'),
    ('NFRS_SME_2017.P17', 'NFRS for SMEs 2017 §4 · Total non-current liabilities', 'P15 + P16', 'reference'),
    ('NFRS_SME_2017.P22', 'NFRS for SMEs 2017 §4 · Total current liabilities', 'P18 + P19 + P20 + P21', 'reference'),
    ('NFRS_SME_2017.P23', 'NFRS for SMEs 2017 §4 · Total liabilities', 'P17 + P22', 'reference'),
    ('NFRS_SME_2017.P24', 'NFRS for SMEs 2017 §4 · Total equity and liabilities', 'P14 + P23', 'reference'),
    ('NFRS_SME_2017.I03', 'NFRS for SMEs 2017 §5 · Gross profit', 'I01 − I02', 'reference'),
    ('NFRS_SME_2017.I08', 'NFRS for SMEs 2017 §5 · Operating profit', 'I03 + I04 − I05 − I06 − I07', 'reference'),
    ('NFRS_SME_2017.I11', 'NFRS for SMEs 2017 §5 · Profit before tax', 'I08 + I09 − I10', 'reference'),
    ('NFRS_SME_2017.I13', 'NFRS for SMEs 2017 §5 · Profit for the year', 'I11 − I12', 'reference'),
    ('NFRS_SME_2017.C01', 'NFRS for SMEs 2017 §5 · Profit for the year', 'I13', 'reference'),
    ('NFRS_SME_2017.C04', 'NFRS for SMEs 2017 §5 · Total comprehensive income', 'C01 + C02 + C03', 'reference'),
    ('NFRS_SME_2017.E03', 'NFRS for SMEs 2017 §6 · Adjusted opening balances', 'E01 + E02', 'reference'),
    ('NFRS_SME_2017.E04', 'NFRS for SMEs 2017 §6 · Profit allocated to retained earnings', 'I13 in retained earnings only', 'reference'),
    ('NFRS_SME_2017.E05', 'NFRS for SMEs 2017 §6 · Other comprehensive income allocated to reserves', 'C02 + C03 in reserves only', 'reference'),
    ('NFRS_SME_2017.E09', 'NFRS for SMEs 2017 §6 · Closing balances', 'E03 + E04 + E05 + E06 − E07 + E08 per component', 'reference'),
    ('NFRS_SME_2017.F01', 'NFRS for SMEs 2017 §7 · Profit for the year', 'I13', 'reference'),
    ('NFRS_SME_2017.F02', 'NFRS for SMEs 2017 §7 · Income tax expense added back', 'I12', 'reference'),
    ('NFRS_SME_2017.F07', 'NFRS for SMEs 2017 §7 · Net operating cash flow', 'F01 + F02 + F03 + F04 + F05 − F06', 'reference'),
    ('NFRS_SME_2017.F11', 'NFRS for SMEs 2017 §7 · Net investing cash flow', 'F09 − F08 + F10', 'reference'),
    ('NFRS_SME_2017.F17', 'NFRS for SMEs 2017 §7 · Net financing cash flow', 'F12 − F13 + F14 − F15 + F16', 'reference'),
    ('NFRS_SME_2017.F18', 'NFRS for SMEs 2017 §7 · Net change before exchange effects', 'F07 + F11 + F17', 'reference'),
    ('NFRS_SME_2017.F21', 'NFRS for SMEs 2017 §7 · Closing cash and equivalents', 'F20 + F18 + F19', 'reference');

INSERT INTO report_lines VALUES
    ('NFRS_SME_2017', 'financial_position', 1, 'P01', 'Property, plant and equipment', '4', NULL),
    ('NFRS_SME_2017', 'financial_position', 2, 'P02', 'Intangible assets', '5', NULL),
    ('NFRS_SME_2017', 'financial_position', 3, 'P03', 'Other non-current assets', '6', NULL),
    ('NFRS_SME_2017', 'financial_position', 4, 'P04', 'Total non-current assets', NULL, 'NFRS_SME_2017.P04'),
    ('NFRS_SME_2017', 'financial_position', 5, 'P05', 'Inventory', '7', NULL),
    ('NFRS_SME_2017', 'financial_position', 6, 'P06', 'Trade receivables, net', '8', NULL),
    ('NFRS_SME_2017', 'financial_position', 7, 'P07', 'Other current assets', '9', NULL),
    ('NFRS_SME_2017', 'financial_position', 8, 'P08', 'Cash and cash equivalents', '10', NULL),
    ('NFRS_SME_2017', 'financial_position', 9, 'P09', 'Total current assets', NULL, 'NFRS_SME_2017.P09'),
    ('NFRS_SME_2017', 'financial_position', 10, 'P10', 'Total assets', NULL, 'NFRS_SME_2017.P10'),
    ('NFRS_SME_2017', 'financial_position', 11, 'P11', 'Contributed capital', '11', NULL),
    ('NFRS_SME_2017', 'financial_position', 12, 'P12', 'Reserves', '11', NULL),
    ('NFRS_SME_2017', 'financial_position', 13, 'P13', 'Retained earnings including current profit', '11', NULL),
    ('NFRS_SME_2017', 'financial_position', 14, 'P14', 'Total equity', NULL, 'NFRS_SME_2017.P14'),
    ('NFRS_SME_2017', 'financial_position', 15, 'P15', 'Non-current borrowings', '12', NULL),
    ('NFRS_SME_2017', 'financial_position', 16, 'P16', 'Other non-current liabilities', '13', NULL),
    ('NFRS_SME_2017', 'financial_position', 17, 'P17', 'Total non-current liabilities', NULL, 'NFRS_SME_2017.P17'),
    ('NFRS_SME_2017', 'financial_position', 18, 'P18', 'Trade payables', '14', NULL),
    ('NFRS_SME_2017', 'financial_position', 19, 'P19', 'Current borrowings and instalments', '12', NULL),
    ('NFRS_SME_2017', 'financial_position', 20, 'P20', 'Income tax payable', '15', NULL),
    ('NFRS_SME_2017', 'financial_position', 21, 'P21', 'Other current liabilities', '16', NULL),
    ('NFRS_SME_2017', 'financial_position', 22, 'P22', 'Total current liabilities', NULL, 'NFRS_SME_2017.P22'),
    ('NFRS_SME_2017', 'financial_position', 23, 'P23', 'Total liabilities', NULL, 'NFRS_SME_2017.P23'),
    ('NFRS_SME_2017', 'financial_position', 24, 'P24', 'Total equity and liabilities', NULL, 'NFRS_SME_2017.P24'),
    ('NFRS_SME_2017', 'profit_or_loss', 1, 'I01', 'Net sales', '17', NULL),
    ('NFRS_SME_2017', 'profit_or_loss', 2, 'I02', 'Cost of sales', '18', NULL),
    ('NFRS_SME_2017', 'profit_or_loss', 3, 'I03', 'Gross profit', NULL, 'NFRS_SME_2017.I03'),
    ('NFRS_SME_2017', 'profit_or_loss', 4, 'I04', 'Other operating income', '19', NULL),
    ('NFRS_SME_2017', 'profit_or_loss', 5, 'I05', 'Selling and distribution costs', '20', NULL),
    ('NFRS_SME_2017', 'profit_or_loss', 6, 'I06', 'Administration costs', '21', NULL),
    ('NFRS_SME_2017', 'profit_or_loss', 7, 'I07', 'Other operating expenses', '22', NULL),
    ('NFRS_SME_2017', 'profit_or_loss', 8, 'I08', 'Operating profit', NULL, 'NFRS_SME_2017.I08'),
    ('NFRS_SME_2017', 'profit_or_loss', 9, 'I09', 'Finance income', '23', NULL),
    ('NFRS_SME_2017', 'profit_or_loss', 10, 'I10', 'Finance costs', '23', NULL),
    ('NFRS_SME_2017', 'profit_or_loss', 11, 'I11', 'Profit before tax', NULL, 'NFRS_SME_2017.I11'),
    ('NFRS_SME_2017', 'profit_or_loss', 12, 'I12', 'Income tax expense', '15', NULL),
    ('NFRS_SME_2017', 'profit_or_loss', 13, 'I13', 'Profit for the year', NULL, 'NFRS_SME_2017.I13'),
    ('NFRS_SME_2017', 'comprehensive_income', 1, 'C01', 'Profit for the year', NULL, 'NFRS_SME_2017.C01'),
    ('NFRS_SME_2017', 'comprehensive_income', 2, 'C02', 'Other comprehensive income never reclassified, net of tax', '24', NULL),
    ('NFRS_SME_2017', 'comprehensive_income', 3, 'C03', 'Other comprehensive income potentially reclassified, net of tax', '24', NULL),
    ('NFRS_SME_2017', 'comprehensive_income', 4, 'C04', 'Total comprehensive income', NULL, 'NFRS_SME_2017.C04'),
    ('NFRS_SME_2017', 'changes_in_equity', 1, 'E01', 'Opening balances', '11', NULL),
    ('NFRS_SME_2017', 'changes_in_equity', 2, 'E02', 'Prior-period corrections and policy adjustments', '11', NULL),
    ('NFRS_SME_2017', 'changes_in_equity', 3, 'E03', 'Adjusted opening balances', NULL, 'NFRS_SME_2017.E03'),
    ('NFRS_SME_2017', 'changes_in_equity', 4, 'E04', 'Profit allocated to retained earnings', NULL, 'NFRS_SME_2017.E04'),
    ('NFRS_SME_2017', 'changes_in_equity', 5, 'E05', 'Other comprehensive income allocated to reserves', NULL, 'NFRS_SME_2017.E05'),
    ('NFRS_SME_2017', 'changes_in_equity', 6, 'E06', 'Owner contributions', '11', NULL),
    ('NFRS_SME_2017', 'changes_in_equity', 7, 'E07', 'Dividends declared', '11', NULL),
    ('NFRS_SME_2017', 'changes_in_equity', 8, 'E08', 'Transfers between components', '11', NULL),
    ('NFRS_SME_2017', 'changes_in_equity', 9, 'E09', 'Closing balances', NULL, 'NFRS_SME_2017.E09'),
    ('NFRS_SME_2017', 'cash_flows', 1, 'F01', 'Profit for the year', NULL, 'NFRS_SME_2017.F01'),
    ('NFRS_SME_2017', 'cash_flows', 2, 'F02', 'Income tax expense added back', NULL, 'NFRS_SME_2017.F02'),
    ('NFRS_SME_2017', 'cash_flows', 3, 'F03', 'Depreciation and amortisation expensed', '4, 5', NULL),
    ('NFRS_SME_2017', 'cash_flows', 4, 'F04', 'Other noncash and classification adjustments', '25', NULL),
    ('NFRS_SME_2017', 'cash_flows', 5, 'F05', 'Operating working capital adjustment', '25', NULL),
    ('NFRS_SME_2017', 'cash_flows', 6, 'F06', 'Operating income tax paid', '15', NULL),
    ('NFRS_SME_2017', 'cash_flows', 7, 'F07', 'Net operating cash flow', NULL, 'NFRS_SME_2017.F07'),
    ('NFRS_SME_2017', 'cash_flows', 8, 'F08', 'Purchase of long-term assets', '25', NULL),
    ('NFRS_SME_2017', 'cash_flows', 9, 'F09', 'Asset disposal proceeds', '25', NULL),
    ('NFRS_SME_2017', 'cash_flows', 10, 'F10', 'Other net investing flows', '25', NULL),
    ('NFRS_SME_2017', 'cash_flows', 11, 'F11', 'Net investing cash flow', NULL, 'NFRS_SME_2017.F11'),
    ('NFRS_SME_2017', 'cash_flows', 12, 'F12', 'Borrowing proceeds', '12', NULL),
    ('NFRS_SME_2017', 'cash_flows', 13, 'F13', 'Principal repaid', '12', NULL),
    ('NFRS_SME_2017', 'cash_flows', 14, 'F14', 'Capital received in cash', '11', NULL),
    ('NFRS_SME_2017', 'cash_flows', 15, 'F15', 'Dividends paid', '11', NULL),
    ('NFRS_SME_2017', 'cash_flows', 16, 'F16', 'Other net financing flows', '25', NULL),
    ('NFRS_SME_2017', 'cash_flows', 17, 'F17', 'Net financing cash flow', NULL, 'NFRS_SME_2017.F17'),
    ('NFRS_SME_2017', 'cash_flows', 18, 'F18', 'Net change before exchange effects', NULL, 'NFRS_SME_2017.F18'),
    ('NFRS_SME_2017', 'cash_flows', 19, 'F19', 'Exchange effect on cash and equivalents', '25', NULL),
    ('NFRS_SME_2017', 'cash_flows', 20, 'F20', 'Opening cash and equivalents', '10', NULL),
    ('NFRS_SME_2017', 'cash_flows', 21, 'F21', 'Closing cash and equivalents', NULL, 'NFRS_SME_2017.F21'),
    ('NFRS_SME_2017', 'notes', 1, 'N01', 'Entity, operations and reporting period', '1', NULL),
    ('NFRS_SME_2017', 'notes', 2, 'N02', 'Basis of preparation, currency and rounding', '2', NULL),
    ('NFRS_SME_2017', 'notes', 3, 'N03', 'Material policies, estimates and judgements', '3', NULL),
    ('NFRS_SME_2017', 'notes', 4, 'N04', 'Tangible assets and depreciation roll-forward', '4', NULL),
    ('NFRS_SME_2017', 'notes', 5, 'N05', 'Intangibles and amortisation roll-forward', '5', NULL),
    ('NFRS_SME_2017', 'notes', 6, 'N06', 'Other long-term assets by category', '6', NULL),
    ('NFRS_SME_2017', 'notes', 7, 'N07', 'Stock categories, costing method and write-downs', '7', NULL),
    ('NFRS_SME_2017', 'notes', 8, 'N08', 'Gross receivables and impairment allowance', '8', NULL),
    ('NFRS_SME_2017', 'notes', 9, 'N09', 'Advances and other current assets', '9', NULL),
    ('NFRS_SME_2017', 'notes', 10, 'N10', 'Cash components and reconciliation', '10', NULL),
    ('NFRS_SME_2017', 'notes', 11, 'N11', 'Capital, reserves and distributions', '11', NULL),
    ('NFRS_SME_2017', 'notes', 12, 'N12', 'Borrowing terms, maturities and movements', '12', NULL),
    ('NFRS_SME_2017', 'notes', 13, 'N13', 'Other long-term obligations', '13', NULL),
    ('NFRS_SME_2017', 'notes', 14, 'N14', 'Trade creditors and terms', '14', NULL),
    ('NFRS_SME_2017', 'notes', 15, 'N15', 'Current tax, deferred tax and reconciliation', '15', NULL),
    ('NFRS_SME_2017', 'notes', 16, 'N16', 'Accruals and other current obligations', '16', NULL),
    ('NFRS_SME_2017', 'notes', 17, 'N17', 'Revenue categories and recognition', '17', NULL),
    ('NFRS_SME_2017', 'notes', 18, 'N18', 'Cost of inventories sold', '18', NULL),
    ('NFRS_SME_2017', 'notes', 19, 'N19', 'Other income breakdown', '19', NULL),
    ('NFRS_SME_2017', 'notes', 20, 'N20', 'Distribution expense breakdown', '20', NULL),
    ('NFRS_SME_2017', 'notes', 21, 'N21', 'Administrative expense breakdown', '21', NULL),
    ('NFRS_SME_2017', 'notes', 22, 'N22', 'Other expenses and expenses by nature', '22', NULL),
    ('NFRS_SME_2017', 'notes', 23, 'N23', 'Finance income and expense breakdown', '23', NULL),
    ('NFRS_SME_2017', 'notes', 24, 'N24', 'Other comprehensive income and related tax', '24', NULL),
    ('NFRS_SME_2017', 'notes', 25, 'N25', 'Cash adjustments, classification and noncash transactions', '25', NULL),
    ('NFRS_SME_2017', 'notes', 26, 'N26', 'Related parties and outstanding balances', '26', NULL),
    ('NFRS_SME_2017', 'notes', 27, 'N27', 'Commitments, contingencies and subsequent events', '27', NULL),
    ('NFRS_SME_2017', 'notes', 28, 'N28', 'Transition reconciliations when first adopting', '28', NULL);

-- Seed only known starter accounts. Preserve existing and custom assignments.
CREATE VIEW sme_starter_mappings AS
WITH defaults(code, name, kind, line_code) AS (VALUES
    ('1000','Cash','asset','P08'), ('1010','Bank','asset','P08'),
    ('1100','Accounts receivable','asset','P06'), ('1200','Inventory','asset','P05'),
    ('1300','Recoverable VAT','asset','P07'), ('2100','VAT payable','liability','P21'),
    ('2000','Accounts payable','liability','P18'), ('3000','Owner capital','equity','P11'),
    ('4000','Sales revenue','income','I01'), ('5000','Cost of goods sold','expense','I02'),
    ('5100','Rent','expense','I06'), ('5200','Utilities','expense','I06')
)
SELECT a.id AS account_id, l.framework, l.statement, l.line_code
FROM accounts a JOIN defaults d USING(code, name, kind)
JOIN report_lines l ON l.framework='NFRS_SME_2017' AND l.line_code=d.line_code;

INSERT INTO reporting_mappings(account_id, framework, statement, line_code)
SELECT account_id, framework, statement, line_code FROM sme_starter_mappings
WHERE true
ON CONFLICT(account_id, framework) DO NOTHING;

-- Sales and purchases provision VAT accounts on first use.
CREATE TRIGGER map_sme_starter_account AFTER INSERT ON accounts
BEGIN
    INSERT INTO reporting_mappings(account_id, framework, statement, line_code)
    SELECT account_id, framework, statement, line_code FROM sme_starter_mappings
    WHERE account_id = NEW.id
    ON CONFLICT(account_id, framework) DO NOTHING;
END;

PRAGMA user_version = 11;
