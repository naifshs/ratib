"""Builds the iPhone shortcuts as unsigned files. iOS only opens them after `shortcuts sign` on a Mac.

The files are public: they hold no token. The iPhone asks for it when the shortcut is added.
"""
import plistlib
import sys
import uuid
from pathlib import Path

URL = 'https://utlbhvmnqfarvbwugxdr.supabase.co/functions/v1/ingest-sms'
SENDER = 'رسائل راتب'
MANUAL = 'سجّل مصروف'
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


def when(name, variable, condition, then, **params):
    group = {'GroupingIdentifier': uid(name)}
    return [
        action('conditional', **group, WFControlFlowMode=0, WFCondition=condition,
               WFInput={'Type': 'Variable', 'Variable': value(variable)}, **params),
        *then,
        action('conditional', name + '-end', **group, WFControlFlowMode=2),
    ]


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
        'WFWorkflowInputContentItemClasses': ['WFStringContentItem', 'WFRichTextContentItem', 'WFGenericFileContentItem'],
        'WFWorkflowOutputContentItemClasses': [],
        'WFQuickActionSurfaces': [],
        'WFWorkflowTypes': [],
    }


CONTAINS, HAS_NO_VALUE = 99, 101
TOKEN, MESSAGE, REPLY = out('token', 'Text'), out('message', 'Text'), out('reply', 'Contents of URL')
SAYS = {**REPLY, 'Aggrandizements': [{'Type': 'WFDictionaryValueVariableAggrandizement', 'DictionaryKey': 'message'}]}

sender = workflow([
    action('gettext', 'token', WFTextActionText=''),
    action('gettext', 'message', WFTextActionText=text('{}', INPUT)),
    *(a for code in CODES for a in when(f'code-{code}', MESSAGE, CONTAINS, [action('exit')],
                                        WFConditionalActionString=code)),
    action('downloadurl', 'reply', WFURL=URL, WFHTTPMethod='POST', ShowHeaders=True,
           WFHTTPHeaders=fields({'x-ingest-token': TOKEN}),
           WFHTTPBodyType='JSON', WFJSONValues=fields({'text': MESSAGE})),
    # Tapped by hand: say whether the connection works
    *when('by-hand', INPUT, HAS_NO_VALUE, [
        action('alert', WFAlertActionTitle='راتب', WFAlertActionMessage=text('{}', SAYS), WFAlertActionCancelButtonShown=False),
    ]),
], 59412, 0x1D6353FF, [
    {'ActionIndex': 0, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '',
     'Text': 'الصق الرمز السري من راتب'},
])

manual = workflow([
    action('ask', 'amount', WFAskActionPrompt='كم المبلغ؟', WFInputType='Number'),
    action('ask', 'what', WFAskActionPrompt='على ماذا؟', WFInputType='Text'),
    action('gettext', 'expense', WFTextActionText=text('سجل مصروف: {} ريال لدى {}',
           out('amount', 'Provided Input'), out('what', 'Provided Input'))),
    action('runworkflow', WFWorkflowName=SENDER, WFInput=value(out('expense', 'Text')),
           WFWorkflow={'workflowName': SENDER, 'isSelf': False}),
], 59412, 0x1D6353FF)

if __name__ == '__main__':
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    for name, content in {'ratib-messages': sender, 'ratib-expense': manual}.items():
        (folder / f'{name}.shortcut').write_bytes(plistlib.dumps(content, fmt=plistlib.FMT_BINARY))
