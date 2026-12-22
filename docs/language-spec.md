# VIPER LANGUAGE SPECIFICATION

**Specification version:** 1.0  
**Language name:** Viper  
**File extension:** `.vpr`

## 1. Syntax Philosophy

Viper uses JavaScript-inspired syntax with:
- Curly braces for blocks.
- Optional semicolons.
- `let` and `const` declarations.
- `fn` for function declarations.
- Parentheses for function calls.
- Square brackets for lists.
- Curly braces for maps.
- `//` and `/* */` comments.

## 2. Keywords

```text
let
const
fn
return
if
else
while
for
true
false
nil
and
or
not
break
continue
```

## 3. Data Types

### Number

```viper
let age = 23
let price = 99.50
let result = -42
```

Numbers use IEEE 754 double-precision floating-point semantics.

### String

```viper
let name = "Viper"
let message = 'Hello World'
```

Support:
- `\n`
- `\t`
- `\r`
- `\\`
- `\"`
- `\'`

### Boolean

```viper
let active = true
let completed = false
```

### Nil

```viper
let result = nil
```

### List

```viper
let numbers = [10, 20, 30]
let names = ["A", "B", "C"]

print(numbers[0])
```

Lists are mutable.

### Map

```viper
let user = {
    name: "Sayan",
    age: 23,
    active: true
}

print(user.name)
print(user["name"])
```

Maps support string keys in Version 1.0.

## 4. Variables

```viper
let language = "Viper"
const version = 1

language = "Viper 1.0"

// version = 2 produces a runtime error
```

- `let`: mutable binding.
- `const`: immutable binding.
- Duplicate declarations in the same scope are errors.
- Reading an undefined variable produces an error.

## 5. Operators

### Arithmetic

```text
+ - * / % **
```

### Comparison

```text
== != < > <= >=
```

Equality uses value semantics for primitive values and reference identity for composite values and functions.

### Logical

```text
and or not
```

Logical operators short-circuit and return operands.

### Assignment

```text
= += -= *= /=
```

### Other

```text
!
.
,
:
;
()
[]
{}
|>
```

`!` is the unary logical NOT operator. `not` is its keyword equivalent.

## 6. Operator Precedence

From highest to lowest:

| Precedence | Operators | Associativity |
|---|---|---|
| 1 | Function call, property access, indexing | Left |
| 2 | `**` | Right |
| 3 | Unary `-`, `!`, `not` | Right |
| 4 | `*`, `/`, `%` | Left |
| 5 | `+`, `-` | Left |
| 6 | `<`, `>`, `<=`, `>=` | Left |
| 7 | `==`, `!=` | Left |
| 8 | `and` | Left |
| 9 | `or` | Left |
| 10 | `|>` | Left |
| 11 | `=`, `+=`, `-=`, `*=`, `/=` | Right |

Assignment targets must be valid assignable expressions.

## 7. Functions

```viper
fn greet(name) {
    print("Hello, " + name)
}

greet("Sayan")
```

Functions:
- Are first-class values.
- Can be assigned to variables.
- Can be passed as arguments.
- Can be returned from other functions.
- Use lexical scoping.
- Support closures.

### Return

```viper
fn add(a, b) {
    return a + b
}

let result = add(10, 20)
print(result)
```

Functions without an explicit return produce `nil`.

## 8. Conditional Statements

```viper
let age = 20

if (age >= 18) {
    print("Adult")
} else {
    print("Minor")
}
```

Conditions use Viper truthiness:
- `false` and `nil` are false.
- Everything else is true.

## 9. Loops

### While

```viper
let count = 0

while (count < 5) {
    print(count)
    count += 1
}
```

### For

```viper
for (let i = 0; i < 5; i += 1) {
    print(i)
}
```

### Break and Continue

```viper
for (let i = 0; i < 10; i += 1) {
    if (i == 3) {
        continue
    }

    if (i == 7) {
        break
    }

    print(i)
}
```

## 10. The Viper Pipe Operator

The pipe operator is the signature feature of Viper.

Syntax:

```viper
value |> function
value |> function()
value |> function(arg1, arg2)
```

Semantics:

The left-hand expression is evaluated first. Its resulting value is passed as the first positional argument to the right-hand callable.

Examples:

```viper
fn double(x) {
    return x * 2
}

let result = 10 |> double

print(result)
```

Output:

```text
20
```

### Pipe with arguments

```viper
fn add(a, b) {
    return a + b
}

let result = 10 |> add(5)

print(result)
```

Output:

```text
15
```

Equivalent operation:

```viper
add(10, 5)
```

### Pipe chaining

```viper
fn double(x) {
    return x * 2
}

fn addTen(x) {
    return x + 10
}

let result = 5
    |> double
    |> addTen

print(result)
```

Output:

```text
20
```

### Pipe with standard library

```viper
let numbers = [1, 2, 3, 4, 5]

fn square(x) {
    return x * x
}

let result = numbers
    |> map(square)
    |> filter(fn(x) { return x > 5 })
```

The anonymous function syntax above is supported in Version 1.0.

### Pipe rules

1. The left operand is evaluated exactly once.
2. The right operand must evaluate to a callable value.
3. The left value is inserted as the first argument.
4. Explicit arguments follow the inserted value.
5. Pipes associate from left to right.
6. A pipe cannot silently invoke non-callable values.
7. Pipe execution counts toward the normal execution budget.

## 11. Anonymous Functions and Closures

```viper
let multiply = fn(a, b) {
    return a * b
}

print(multiply(4, 5))
```

Closure:

```viper
fn makeCounter() {
    let count = 0

    return fn() {
        count += 1
        return count
    }
}

let counter = makeCounter()

print(counter())
print(counter())
print(counter())
```

Output:

```text
1
2
3
```

## 12. Standard Library

### Output

```viper
print("Hello")
```

### Length

```viper
len([1, 2, 3])
len("Viper")
```

### Type

```viper
type(10)
type("Hello")
type(true)
```

### Range

```viper
range(5)
range(1, 6)
range(0, 10, 2)
```

The result is a list of numbers. Range is end-exclusive.

### Map

```viper
fn double(x) {
    return x * 2
}

let result = map([1, 2, 3], double)
```

### Filter

```viper
fn isEven(x) {
    return x % 2 == 0
}

let result = filter([1, 2, 3, 4], isEven)
```

### Reduce

```viper
fn add(a, b) {
    return a + b
}

let result = reduce([1, 2, 3, 4], add, 0)
```

### Mutation

```viper
let items = [1, 2]

push(items, 3)
let last = pop(items)
```

### Conversion

```viper
str(100)
number("42")
```

## 13. Comments

Single line:

```viper
// This is a comment
```

Multiline:

```viper
/*
This is a
multiline comment.
*/
```

## 14. Error Categories

- LexicalError
- SyntaxError
- RuntimeError
- TypeError
- ReferenceError
- StackOverflowError
- ExecutionLimitError

All source-related errors must include line and column.

## 15. Execution Constraints

- Maximum call depth: configurable, default 256.
- Maximum executed instructions: configurable.
- Maximum generated range size: configurable.
- Maximum collection size: configurable.
- Maximum output size: configurable.
- Browser execution must occur in a Web Worker.

Limits must be enforced by the interpreter, not only by the UI.

## 16. Version 1.0 Exclusions

- Classes and inheritance.
- Async/await.
- Generators.
- Exceptions and try/catch.
- Modules and imports.
- File and network access.
- Native extensions.
- Static type annotations.
- User-defined operator overloading.

These features may be considered for future versions.

## 17. Lexical and statement boundary decisions

- Block comments do not nest. The first closing `*/` ends a block comment.
- Strings cannot contain literal line breaks. Use the supported escape sequences
  for newline and carriage return. Both quote styles support the escapes listed
  in Section 3.
- A line break immediately after `return` terminates the return statement and
  produces `nil`, even if the next line could begin an expression. A line break
  inside a comment counts for this rule.
- `print` is an ordinary native callable. It is not a keyword or a special
  statement. Both `print("Hello")` and `value |> print` use callable semantics.

## 18. Conditional and escape diagnostics

- An `else` attaches to the nearest preceding unmatched `if` in the same
  statement context. Braces can be used to make the intended grouping explicit.
- An unsupported or malformed string escape sequence produces a
  `LexicalError` with precise line and column information. The location points
  to the backslash that begins the invalid escape. This applies to both
  single-quoted and double-quoted strings.

## 19. Collection and standard library decisions

Lists use zero-based, finite integer indexes. Reading or assigning outside
the current bounds is an error. Maps accept string keys, and dot access is
equivalent to access by the corresponding string key. Missing keys read as nil.
The last value wins for duplicate literal keys. Lists and maps compare by
reference identity.

Built-in names are immutable bindings in a parent scope and may be shadowed
by declarations. Print accepts any number of arguments, separates them with
spaces, adds a newline and returns nil. String conversion formats values using
the same representation as print. Strings inside collections are quoted,
maps use key-value notation, and cyclic references appear as <cycle>.
Type names match the runtime tags, including function, list and map.
Number conversion accepts numbers and trimmed numeric strings and rejects
empty or invalid strings and other types.

Push appends to a list and returns nil. Pop removes and returns the last item,
or nil for an empty list. Range accepts stop, start and stop, or start, stop
and step. The default step is 1, the end is exclusive and zero step is an
error. Map and filter accept a list and a callable. Reduce accepts a list,
a callable and an initial accumulator. Map and filter call their callback
with each item. Reduce passes the accumulator followed by the item.
Callbacks iterate over a snapshot of the input list.
