"""Builds the iPhone shortcut as an unsigned file. iOS only opens it after `shortcuts sign` on a Mac.

The file is public: it holds no token. The iPhone asks for it when the shortcut is added.

Without a Mac: python3 shortcuts/build.py unsigned, sign the file at https://sign.shortcuty.app (an independent service),
compare the signed file's content with what was sent, and save it in public/ under the same name.
"""
import plistlib
import sys
import uuid
from pathlib import Path

URL = 'https://utlbhvmnqfarvbwugxdr.supabase.co/functions/v1/ingest-sms'
NAME = 'سجّل مصروف'  # the file's name becomes the shortcut's name, which Siri listens for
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


CONTAINS, HAS_NO_VALUE = 99, 101
MESSAGE = {'Type': 'Variable', 'VariableName': 'الرسالة'}

shortcut = workflow([
    action('gettext', 'token', WFTextActionText=''),
    # An automation passes the bank's message. Without one, a person or Siri started the shortcut: ask.
    *when('by-hand', INPUT, HAS_NO_VALUE, [
        action('ask', 'amount', WFAskActionPrompt='كم المبلغ؟', WFInputType='Number'),
        action('ask', 'what', WFAskActionPrompt='على ماذا؟', WFInputType='Text'),
        action('gettext', 'expense', WFTextActionText=text('سجل مصروف: {} ريال لدى {}',
               out('amount', 'Provided Input'), out('what', 'Provided Input'))),
        save('expense', 'Text', MESSAGE),
    ], [
        action('gettext', 'received', WFTextActionText=text('{}', INPUT)),
        save('received', 'Text', MESSAGE),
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

if __name__ == '__main__':
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f'{NAME}.shortcut').write_bytes(plistlib.dumps(shortcut, fmt=plistlib.FMT_BINARY))
