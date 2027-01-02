"""Builds the iPhone shortcuts as unsigned files. iOS only opens them after `shortcuts sign` on a Mac.

The files are public: they hold no token. The iPhone asks for it when the first shortcut is added.

Without a Mac: python3 shortcuts/build.py unsigned, sign each file with the documented API of
https://sign.shortcuty.app (an independent service), compare the signed file's content with what was sent, and save it in public/ under the same name.
"""
import plistlib
import sys
import uuid
from pathlib import Path

URL = 'https://utlbhvmnqfarvbwugxdr.supabase.co/functions/v1/ingest-sms'
# The file's name becomes the shortcut's name. Siri listens for the first one.
NAME = 'سجّل مصروف'
COLLECT = 'سحب رسائل البنك'
# Messages with these words never leave the iPhone. The server rejects codes too.
CODES = ['رمز', 'OTP']
HERE = '\ufffc'  # stands for a variable inside a text


def uid(name):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f'ratib/{name}')).upper()


def out(name, label):
    return {'Type': 'ActionOutput', 'OutputUUID': uid(name), 'OutputName': label}


INPUT = {'Type': 'ExtensionInput'}


def text(template, *variables):
    """A text with {} where each variable goes."""
    parts = template.split('{}')
    assert len(parts) == len(variables) + 1
    string, at = parts[0], {}
    for variable, part in zip(variables, parts[1:]):
        at[f'{{{len(string.encode("utf-16-le")) // 2}, 1}}'] = variable
        string += HERE + part
    return {'Value': {'string': string, 'attachmentsByRange': at}, 'WFSerializationType': 'WFTextTokenString'}


def value(variable):
    return {'Value': variable, 'WFSerializationType': 'WFTextTokenAttachment'}


def fields(items):
    return {'Value': {'WFDictionaryFieldValueItems': [
        {'WFItemType': 0, 'WFKey': text(k), 'WFValue': text('{}', v)} for k, v in items.items()
    ]}, 'WFSerializationType': 'WFDictionaryFieldValue'}


def action(kind, name=None, **params):
    if name:
        params['UUID'] = uid(name)
    return {'WFWorkflowActionIdentifier': f'is.workflow.actions.{kind}', 'WFWorkflowActionParameters': params}


def when(name, variable, condition, then, otherwise=(), **params):
    group = {'GroupingIdentifier': uid(name)}
    return [
        action('conditional', **group, WFControlFlowMode=0, WFCondition=condition,
               WFInput={'Type': 'Variable', 'Variable': value(variable)}, **params),
        *then,
        *([action('conditional', **group, WFControlFlowMode=1), *otherwise] if otherwise else []),
        action('conditional', name + '-end', **group, WFControlFlowMode=2),
    ]


def save(name, label, variable):
    return action('setvariable', WFVariableName=variable['VariableName'], WFInput=value(out(name, label)))


# What a new shortcut accepts by default
ACCEPTS = ['AppStoreApp', 'Article', 'Contact', 'Date', 'EmailAddress', 'GenericFile', 'Image', 'iTunesProduct', 'Location',
           'DCMapsLink', 'AVAsset', 'PDF', 'PhoneNumber', 'RichText', 'SafariWebPage', 'String', 'URL']


def workflow(actions, glyph, color, questions=()):
    return {
        'WFWorkflowActions': actions,
        'WFWorkflowClientVersion': '2607.0.2',
        'WFWorkflowMinimumClientVersion': 900,
        'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowHasOutputFallback': False,
        'WFWorkflowHasShortcutInputVariables': any('ExtensionInput' in str(a) for a in actions),
        'WFWorkflowIcon': {'WFWorkflowIconGlyphNumber': glyph, 'WFWorkflowIconStartColor': color},
        'WFWorkflowImportQuestions': list(questions),
        'WFWorkflowInputContentItemClasses': [f'WF{x}ContentItem' for x in ACCEPTS],
        'WFWorkflowOutputContentItemClasses': [],
        'WFQuickActionSurfaces': [],
        'WFWorkflowTypes': [],
    }


CONTAINS, HAS_VALUE, HAS_NO_VALUE = 99, 100, 101
MESSAGE = {'Type': 'Variable', 'VariableName': 'الرسالة'}

DIGIT = '[0-9٠-٩]'
CURRENCY = r'ريال|(?<!\p{L})ر\.? ?س(?!\p{L})|\bsar|sar\b|\bsr\b|[0-9]sr\b|\u20C1|\uFDFC'
FOREIGN = r'\b(?:usd|eur|gbp|aed|kwd|bhd|qar|omr|egp|try)\b|\$|€|£|دولار|يورو|درهم|دينار'
# One automation can run on every message, so the shortcut itself decides what may leave the iPhone: a word for a
# transaction, a currency, and what only banks write: a masked number, or a date with its time next to it.
# A new purchase confirmed by Tabby or Tamara may leave too, with an amount; their reminders and offers may not.
# Codes are out, and so are a biller's thanks for a payment the bank reports itself.
IS_TRANSACTION = ''.join([
    '(?is)^',
    r'(?!.*(?:رمز|كلم[ةه] (?:ال)?(?:مرور|سر)|الرقم السري|كود|\botp\b|\bcode\b|passcode|password|verification|نشكرك على سداد))',
    '(?:',
    r'(?=.*(?:شراء|مشتريات|نقاط بيع|سداد|مدفوعات|فاتور|حوال|تحويل|استرداد|استرجاع|مسترد|مرتجع|عكس عملي|[إا]عادة مبلغ|[إا]يداع|[إا]ضافة مبلغ'
    r'|شحن|سحب|صراف|خصم قسط|خصم مبلغ|تم خصم|purchase|\bpos\b|transfer|refund|revers|deposit|withdraw|\batm\b|payment|sadad|top.?up))',
    rf'(?=.*(?:{CURRENCY}|{FOREIGN}))',
    rf'(?=.*(?:(?:[*•]+|(?<![a-z])x{{2,}}) ?{DIGIT}{{3,4}}|{DIGIT}{{3,4}}[*•;]'
    rf'|{DIGIT}{{1,4}}[-/]{DIGIT}{{1,2}}[-/]{DIGIT}{{1,4}}[^0-9٠-٩\n]{{1,8}}{DIGIT}{{1,2}}:{DIGIT}{{2}}))',
    r'|(?=.*(?:ت[أا]كيد (?:طلبك|شرا[ءئ]ك|(?:عملي[ةه] )?(?:ال)?شراء|مشترياتك)|\b(?:order|purchase)\b.*\bconfirmed|\bconfirmed\b.*\b(?:order|purchase)\b))',
    rf'(?=.*(?:تابي|تمارا|tabby|tamara|نوع التمويل))(?=.*(?:{CURRENCY}))',
    ')',
    '.+$',
])

shortcut = workflow([
    action('gettext', 'token', WFTextActionText=''),
    # An automation passes the message it received. Without one, a person or Siri started the shortcut: ask.
    *when('by-hand', INPUT, HAS_NO_VALUE, [
        action('ask', 'amount', WFAskActionPrompt='كم المبلغ؟', WFInputType='Number'),
        action('ask', 'what', WFAskActionPrompt='على ماذا؟', WFInputType='Text'),
        action('gettext', 'expense', WFTextActionText=text('سجل مصروف: {} ريال لدى {}',
               out('amount', 'Provided Input'), out('what', 'Provided Input'))),
        save('expense', 'Text', MESSAGE),
    ], [
        action('gettext', 'received', WFTextActionText=text('{}', INPUT)),
        action('text.match', 'transaction', text=text('{}', out('received', 'Text')),
               WFMatchTextPattern=IS_TRANSACTION, WFMatchTextCaseSensitive=False),
        *when('is-transaction', out('transaction', 'Matches'), HAS_VALUE, [save('received', 'Text', MESSAGE)], [action('exit')]),
    ]),
    *(a for code in CODES for a in when(f'code-{code}', MESSAGE, CONTAINS, [action('exit')],
                                        WFConditionalActionString=code)),
    action('downloadurl', 'reply', WFURL=URL, WFHTTPMethod='POST', ShowHeaders=True,
           WFHTTPHeaders=fields({'x-ingest-token': out('token', 'Text')}),
           WFHTTPBodyType='JSON', WFJSONValues=fields({'text': MESSAGE})),
    *when('answer', INPUT, HAS_NO_VALUE, [
        action('getvalueforkey', 'says', WFInput=value(out('reply', 'Contents of URL')),
               WFGetDictionaryValueType='Value', WFDictionaryKey='message'),
        action('showresult', Text=text('{}', out('says', 'Dictionary Value'))),
    ]),
], 59412, 0x1D6353FF, [
    {'ActionIndex': 0, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '',
     'Text': 'الصق الرمز السري من راتب'},
])

# ---- Collects past bank messages into one text file, to learn how each bank writes. It sends nothing. ----

WORDS = ['شراء', 'سداد', 'حوالة', 'تحويل', 'استرداد', 'إيداع', 'شحن', 'Purchase', 'Transfer']
# One look at the whole message: a banking word, a currency, and a masked number or a time. Anything that could hold a code is out.
IS_BANK = ''.join([
    '(?is)^',
    r'(?!.*(?:رمز|كلم[ةه] (?:ال)?(?:مرور|سر)|الرقم السري|كود|\botp\b|\bcode\b|passcode|password|verification))',
    r'(?=.*(?:شراء|مشتريات|سداد|فاتور|حوال|تحويل|استرداد|استرجاع|مسترد|[إا]يداع|شحن|خصم|purchase|\bpos\b|transfer|refund|revers|deposit|payment|sadad|top.?up))',
    r'(?=.*(?:ريال|ر\.? ?س|\bsar|sar\b|\bsr\b|[0-9]sr\b|\u20C1|\uFDFC))',
    rf'(?=.*(?:[*x•]+ ?{DIGIT}{{3,4}}|{DIGIT}{{3,4}}[*x•;]|{DIGIT}{{1,2}}:{DIGIT}{{2}}))',
    '.+$',
])
# Everything but the last 4 digits of a long number, also when it is written in groups
LONG_NUMBER = (rf'{DIGIT}{{3,}}(?={DIGIT}{{4}}(?!{DIGIT}))'
               rf'|(?<!{DIGIT})(?:{DIGIT}{{4}}[ -]){{2,}}(?={DIGIT}{{2,4}}(?!{DIGIT}))')
FOUND = {'Type': 'Variable', 'VariableName': 'الرسائل'}


def of_message(name):
    return {'Type': 'Variable', 'VariableName': 'Repeat Item', 'Aggrandizements': [{
        'Type': 'WFPropertyVariableAggrandizement', 'PropertyName': name,
        'PropertyUserInfo': {'WFLinkEntityContentPropertyUserInfoPropertyIdentifier': name}}]}


def find_messages(name, words, limit):
    rows = [{'Property': 'body', 'Operator': CONTAINS, 'Removable': True, 'Values': {'String': text(w), 'Unit': 4}} for w in words]
    return {'WFWorkflowActionIdentifier': 'com.apple.MobileSMS.MessageEntity', 'WFWorkflowActionParameters': {
        'UUID': uid(name),
        'AppIntentDescriptor': {'TeamIdentifier': '0000000000', 'BundleIdentifier': 'com.apple.MobileSMS', 'Name': 'Messages',
                                'AppIntentIdentifier': 'MessageEntity', 'ActionRequiresAppInstallation': True},
        'WFContentItemFilter': {'Value': {'WFActionParameterFilterPrefix': 0, 'WFContentPredicateBoundedDate': False,
                                          'WFActionParameterFilterTemplates': rows},
                                'WFSerializationType': 'WFContentPredicateTableTemplate'},
        'WFContentItemSortProperty': 'date', 'WFContentItemSortOrder': 'Latest First',
        'WFContentItemLimitEnabled': True, 'WFContentItemLimitNumber': limit}}


each = {'GroupingIdentifier': uid('each')}
collect = workflow([
    find_messages('messages', WORDS, 300),
    action('repeat.each', **each, WFControlFlowMode=0, WFInput=value(out('messages', 'Message'))),
    action('text.match', 'bank', text=text('{}', of_message('body')), WFMatchTextPattern=IS_BANK, WFMatchTextCaseSensitive=False),
    *when('is-bank', out('bank', 'Matches'), HAS_VALUE, [
        action('text.replace', 'masked', WFInput=text('{}', out('bank', 'Matches')), WFReplaceTextFind=LONG_NUMBER,
               WFReplaceTextReplace='**', WFReplaceTextRegularExpression=True, WFReplaceTextCaseSensitive=False),
        action('gettext', 'entry', WFTextActionText=text('المرسل: {}\nالتاريخ: {}\n{}\n----------',
               of_message('conversation'), of_message('date'), out('masked', 'Updated Text'))),
        action('appendvariable', WFVariableName=FOUND['VariableName'], WFInput=value(out('entry', 'Text'))),
    ]),
    action('repeat.each', 'each-end', **each, WFControlFlowMode=2),
    *when('any-found', FOUND, HAS_VALUE, [
        action('gettext', 'all', WFTextActionText=text('{}', FOUND)),
        action('setitemname', 'file', WFInput=value(out('all', 'Text')), WFName='رسائل البنك.txt'),
        action('documentpicker.save', 'saved', WFInput=value(out('file', 'Renamed Item')), WFAskWhereToSave=True),
    ], [
        action('showresult', Text='لم أجد رسائل بنك. صوّر هذه الشاشة وأرسلها في المحادثة.'),
    ]),
], 59412, 0x1D6353FF)

if __name__ == '__main__':
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    for name, content in {NAME: shortcut, COLLECT: collect}.items():
        (folder / f'{name}.shortcut').write_bytes(plistlib.dumps(content, fmt=plistlib.FMT_BINARY))
